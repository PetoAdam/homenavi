import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';
import { getNetworkStateAsync } from 'expo-network';

import { createDemoClient } from '@/demo/demoClient';
import { readOfflineStorageEnabled, writeOfflineStorageEnabled } from '@/lib/offlineAccess';
import { saveServerProfile, wasLocallySignedOut } from '@/lib/serverProfileStore';
import { HomeDataProvider, useHomeData } from './HomeDataProvider';
import { SessionProvider, useSession } from './SessionProvider';

let mockClient;
let mockNetworkDown = false;
const mockDatabases = new Map();
const mockProfile = { id: 'stable-home', displayName: 'Home', baseUrl: 'https://home.example', authMode: 'native-cookie', auth: { password: true, passwordReset: false, google: false, twoFactorMethods: [] }, features: {} };

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: async () => 'a'.repeat(64),
}));
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async (name) => {
    let db = mockDatabases.get(name);
    if (!db) { db = new (require('node:sqlite').DatabaseSync)(':memory:'); mockDatabases.set(name, db); }
    return {
      execAsync: async (sql) => { db.exec(sql); },
      getFirstAsync: async (sql, ...args) => db.prepare(sql).get(...args) || null,
      getAllAsync: async (sql, ...args) => db.prepare(sql).all(...args),
      runAsync: async (sql, ...args) => db.prepare(sql).run(...args),
      withTransactionAsync: async (action) => { db.exec('BEGIN'); try { await action(); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; } },
      closeAsync: async () => {},
    };
  },
  deleteDatabaseAsync: async (name) => { const db = mockDatabases.get(name); if (db) db.close(); mockDatabases.delete(name); },
}));
jest.mock('@/shared/core', () => ({
  ...jest.requireActual('@/shared/core'),
  createHomenaviClient: () => mockClient,
}));

function Probe() {
  const session = useSession();
  const home = useHomeData();
  return <View>
    <Text testID="status">{session.status}</Text>
    <Text testID="available">{String(session.offlineAvailable)}</Text>
    <Text testID="storage-enabled">{String(session.offlineStorageEnabled)}</Text>
    <Text testID="snapshot">{JSON.stringify({ loading: home.loading, offline: home.offline, devices: home.devices.map((item) => item.name), rooms: home.rooms.map((item) => item.name), dashboard: !!home.dashboard, savedAt: home.cacheSavedAt })}</Text>
    <Pressable accessibilityLabel="Clear saved data" onPress={() => void session.clearOfflineCache()} />
    <Pressable accessibilityLabel="Disable storage" onPress={() => void session.setOfflineStorageEnabled(false)} />
    <Pressable accessibilityLabel="Enable storage" onPress={() => void session.setOfflineStorageEnabled(true)} />
    <Pressable accessibilityLabel="Sign out" onPress={() => void session.signOut()} />
  </View>;
}
function ScopedProbe() {
  const { profile, user } = useSession();
  return <HomeDataProvider key={`${profile?.id}:${user?.id}`}><Probe /></HomeDataProvider>;
}
const mount = () => render(<SessionProvider><ScopedProbe /></SessionProvider>);

beforeEach(async () => {
  for (const db of mockDatabases.values()) db.close();
  mockDatabases.clear();
  jest.requireMock('expo-secure-store').__store.clear();
  await saveServerProfile(mockProfile);
  mockNetworkDown = false;
  jest.mocked(getNetworkStateAsync).mockImplementation(async () => ({ isConnected: !mockNetworkDown, isInternetReachable: !mockNetworkDown }));
  const demo = createDemoClient();
  mockClient = {
    ...demo,
    getBootstrap: async () => mockNetworkDown ? { success: false, status: 0, networkError: true } : { success: true, status: 200, data: { schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'stable-home', api_version: '1' }, origin: { canonical_url: 'https://home.example' } } },
    getMe: async () => mockNetworkDown ? { success: false, status: 0, networkError: true } : { success: true, status: 200, data: { id: 'user-1', role: 'resident' } },
    listDevices: async () => {
      const response = await demo.listDevices();
      response.data[0].state.password = 'must-not-be-saved';
      return response;
    },
    logout: async () => mockNetworkDown ? { success: false, status: 0, networkError: true } : { success: true, status: 200 },
  };
});

test('automatically caches data, restarts offline and deletes it on sign-out', async () => {
  const first = await mount();
  await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'));
  await waitFor(() => {
    const snapshot = JSON.parse(screen.getByTestId('snapshot').props.children);
    expect(snapshot.savedAt).toBeGreaterThan(0);
    expect(mockDatabases.size).toBe(1);
  });
  const db = [...mockDatabases.values()][0];
  await waitFor(() => expect(db.prepare('SELECT count(*) AS n FROM cache_snapshot').get().n).toBe(7));
  expect(JSON.stringify(db.prepare('SELECT payload FROM cache_snapshot').all())).not.toContain('must-not-be-saved');
  db.prepare('UPDATE cache_identity SET verified_at = ?').run(Date.now() - 365 * 24 * 60 * 60 * 1000);
  await first.unmount();
  mockNetworkDown = true;
  await mount();
  await waitFor(() => {
    expect(screen.getByTestId('status')).toHaveTextContent('offline-ready');
    const snapshot = JSON.parse(screen.getByTestId('snapshot').props.children);
    expect(snapshot).toMatchObject({ loading: false, offline: true, dashboard: true });
    expect(snapshot.devices).toContain('Living room lamp');
    expect(snapshot.rooms).toContain('Kitchen');
  });

  await fireEvent.press(screen.getByLabelText('Sign out'));
  await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('needs-login'));
  await waitFor(() => expect(mockDatabases.size).toBe(0));
  expect(await wasLocallySignedOut()).toBe(true);
});

test('a persisted disabled preference clears a leftover cache before offline startup', async () => {
  const first = await mount();
  await waitFor(() => expect(mockDatabases.size).toBe(1));
  await waitFor(() => expect([...mockDatabases.values()][0].prepare('SELECT count(*) AS n FROM cache_snapshot').get().n).toBe(7));
  await writeOfflineStorageEnabled('stable-home', 'user-1', false);
  await first.unmount();
  mockNetworkDown = true;
  await mount();
  await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unreachable'));
  expect(screen.getByTestId('available')).toHaveTextContent('false');
  expect(mockDatabases.size).toBe(0);
});

test('signing out keeps the disabled storage preference', async () => {
  await mount();
  await waitFor(() => expect(mockDatabases.size).toBe(1));
  await fireEvent.press(screen.getByLabelText('Disable storage'));
  await waitFor(() => expect(screen.getByTestId('storage-enabled')).toHaveTextContent('false'));
  await fireEvent.press(screen.getByLabelText('Sign out'));
  await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('needs-login'));
  expect(await readOfflineStorageEnabled('stable-home', 'user-1')).toBe(false);
});

test('rebuilds the automatic cache after clearing it while signed in', async () => {
  await mount();
  await waitFor(() => expect(mockDatabases.size).toBe(1));
  const firstDb = [...mockDatabases.values()][0];
  await waitFor(() => expect(firstDb.prepare('SELECT count(*) AS n FROM cache_snapshot').get().n).toBe(7));
  await fireEvent.press(screen.getByLabelText('Clear saved data'));
  await waitFor(() => {
    const newDb = [...mockDatabases.values()][0];
    expect(newDb).toBeDefined();
    expect(newDb).not.toBe(firstDb);
    expect(newDb.prepare('SELECT count(*) AS n FROM cache_snapshot').get().n).toBe(7);
  });
});

test('disabling deletes cached data, survives restart, and re-enabling rebuilds it', async () => {
  const first = await mount();
  await waitFor(() => expect(mockDatabases.size).toBe(1));
  await waitFor(() => expect(screen.getByTestId('storage-enabled')).toHaveTextContent('true'));
  await fireEvent.press(screen.getByLabelText('Disable storage'));
  await waitFor(() => {
    expect(screen.getByTestId('storage-enabled')).toHaveTextContent('false');
    expect(mockDatabases.size).toBe(0);
  });
  await first.unmount();
  const second = await mount();
  await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'));
  expect(screen.getByTestId('storage-enabled')).toHaveTextContent('false');
  expect(mockDatabases.size).toBe(0);
  await second.unmount();
  mockNetworkDown = true;
  const third = await mount();
  await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unreachable'));
  expect(screen.getByTestId('available')).toHaveTextContent('false');
  await third.unmount();
  mockNetworkDown = false;
  await mount();
  await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'));
  await fireEvent.press(screen.getByLabelText('Enable storage'));
  await waitFor(() => {
    expect(screen.getByTestId('storage-enabled')).toHaveTextContent('true');
    expect(mockDatabases.size).toBe(1);
  });
  const db = [...mockDatabases.values()][0];
  await waitFor(() => expect(db.prepare('SELECT count(*) AS n FROM cache_snapshot').get().n).toBe(7));
});

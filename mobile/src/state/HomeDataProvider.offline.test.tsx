import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import { getNetworkStateAsync } from 'expo-network';

import { createDemoClient } from '@/demo/demoClient';
import type { CacheDomain, CacheSnapshot, OfflineCache } from '@/lib/offlineCacheTypes';
import { sanitizeOfflineDomain } from '@/lib/offlineSanitize';
import { HomeDataProvider, useHomeData } from './HomeDataProvider';

let mockEpoch = 0;
const mockRetry = jest.fn<() => Promise<void>>();
const mockUnauthorized = jest.fn();
const mockWrite = jest.fn<(snapshot: CacheSnapshot) => Promise<void>>();
const mockRead = jest.fn<() => Promise<CacheSnapshot[]>>();
const mockDisconnect = jest.fn();
const mockRealtime = jest.fn<(baseUrl: string, onChange: () => void) => () => void>();
const mockCache: OfflineCache = {
  identity: { serverId: 'home', userId: 'user', role: 'resident', verifiedAt: Date.now() },
  readAll: () => mockRead(),
  getUsage: async () => 100,
  pruneBefore: async () => {},
  write: (snapshot) => mockWrite(snapshot),
  updateVerifiedAt: async () => {},
  revoke: () => {},
  close: async () => {},
};
let mockSession: any;
jest.mock('@/state/SessionProvider', () => ({ useSession: () => mockSession }));
jest.mock('@/lib/inventoryRealtime', () => ({ connectInventoryRealtime: (baseUrl: string, onChange: () => void) => mockRealtime(baseUrl, onChange) }));

function Probe() {
  const home = useHomeData();
  const [result, setResult] = useState('');
  return <View>
    <Text testID="state">{JSON.stringify({ loading: home.loading, offline: home.offline, devices: home.devices.map((item) => ({ name: item.name, power: item.power })), rooms: home.rooms.map((item) => item.name), groups: home.groups.map((item) => item.name), automations: home.automations.map((item) => item.name), dashboard: !!home.dashboard, missing: home.missingOfflineDomains, errors: home.domainErrors, freshness: home.lastUpdatedAt })}</Text>
    <Text testID="result">{result}</Text>
    <Pressable accessibilityLabel="Refresh" onPress={() => void home.refresh()} />
    <Pressable accessibilityLabel="Try command" onPress={() => { void home.sendDeviceCommand(home.devices[0], { state: { on: false } }).then((ok) => setResult(String(ok))); }} />
    <Pressable accessibilityLabel="Try dashboard save" onPress={() => { void home.saveDashboardDoc({}).then((value) => setResult(String(value.ok))); }} />
  </View>;
}

async function snapshots() {
  const demo = createDemoClient();
  const results: [CacheDomain, any][] = [
    ['devices', await demo.listDevices()], ['ersDevices', await demo.listErsDevices()], ['groups', await demo.listErsGroups()],
    ['rooms', await demo.listErsRooms()], ['tags', await demo.listErsTags()], ['dashboard', await demo.getDashboard()], ['automations', await demo.listWorkflows()],
  ];
  return results.map(([domain, result]) => ({ domain, savedAt: Date.now() - 300000, data: sanitizeOfflineDomain(domain, result.data) }));
}

beforeEach(() => {
  mockEpoch = 0;
  mockRead.mockReset(); mockWrite.mockReset(); mockRetry.mockReset(); mockUnauthorized.mockReset();
  mockRealtime.mockReset(); mockDisconnect.mockClear(); mockRealtime.mockReturnValue(mockDisconnect);
  mockWrite.mockResolvedValue(); mockRetry.mockResolvedValue();
  mockSession = { client: null, status: 'offline-ready', offlineCache: mockCache, markUnauthorized: mockUnauthorized, retry: mockRetry, getSessionEpoch: () => mockEpoch };
});

test('refreshes home data on inventory events and closes the socket on unmount', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(AppState, 'currentState');
  if (!descriptor) throw new Error('App state mock is unavailable.');
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  try {
    const demo = createDemoClient();
    const listRooms = jest.spyOn(demo, 'listErsRooms');
    mockSession = { ...mockSession, status: 'ready', client: { ...demo, baseUrl: 'https://home.example' }, offlineCache: null };
    const view = await render(<HomeDataProvider><Probe /></HomeDataProvider>);
    await waitFor(() => expect(mockRealtime).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(listRooms).toHaveBeenCalledTimes(1));
    await act(async () => { mockRealtime.mock.calls[0][1](); });
    await waitFor(() => expect(listRooms).toHaveBeenCalledTimes(2));
    await view.unmount();
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
  } finally { Object.defineProperty(AppState, 'currentState', descriptor); }
});

test('hydrates backend-shaped snapshots after an offline cold start and blocks mutations', async () => {
  mockRead.mockResolvedValue(await snapshots());
  await render(<HomeDataProvider><Probe /></HomeDataProvider>);
  await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent(/"loading":false/));
  const state = JSON.parse(screen.getByTestId('state').props.children);
  expect(state).toMatchObject({ offline: true, dashboard: true, rooms: ['Living room', 'Kitchen', 'Bedroom'], groups: ['Living room lights', 'Kitchen essentials'], missing: [] });
  expect(state.freshness).toBeGreaterThan(Date.now() - 301000);
  expect(state.devices).toContainEqual({ name: 'Living room lamp', power: 'on' });
  expect(state.automations).toContain('Good morning');
  await fireEvent.press(screen.getByLabelText('Try command'));
  await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('false'));
  await fireEvent.press(screen.getByLabelText('Try dashboard save'));
  await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('false'));
  expect(mockWrite).not.toHaveBeenCalled();
});

test('keeps a saved domain when a partial refresh fails and never writes that failure', async () => {
  const saved = await snapshots();
  mockRead.mockResolvedValue(saved);
  const demo = createDemoClient();
  mockSession = { ...mockSession, status: 'ready', client: { ...demo, listErsGroups: async () => ({ success: false, status: 503, data: null, error: 'unavailable' }) } };
  await render(<HomeDataProvider><Probe /></HomeDataProvider>);
  await waitFor(() => {
    const state = JSON.parse(screen.getByTestId('state').props.children);
    expect(state.groups).toEqual(['Living room lights', 'Kitchen essentials']);
    expect(state.errors.groups).toBeTruthy();
  });
  expect(mockWrite.mock.calls.some(([snapshot]) => snapshot.domain === 'groups')).toBe(false);
  expect(mockWrite.mock.calls.some(([snapshot]) => snapshot.domain === 'rooms')).toBe(true);
});

test('ignores a snapshot that returns after the account epoch changes', async () => {
  let resolve!: (value: any) => void;
  const demo = createDemoClient();
  mockRead.mockResolvedValue([]);
  mockSession = { ...mockSession, status: 'ready', client: { ...demo, listDevices: () => new Promise((finish) => { resolve = finish; }) } };
  await render(<HomeDataProvider><Probe /></HomeDataProvider>);
  await waitFor(() => expect(resolve).toBeDefined());
  mockEpoch += 1;
  await act(async () => { resolve(await demo.listDevices()); });
  expect(mockWrite).not.toHaveBeenCalled();
  const state = JSON.parse(screen.getByTestId('state').props.children);
  expect(state.devices).toEqual([]);
});

test('coalesces repeated device snapshots instead of writing on every refresh', async () => {
  const demo = createDemoClient();
  mockRead.mockResolvedValue([]);
  mockSession = { ...mockSession, status: 'ready', client: demo };
  await render(<HomeDataProvider><Probe /></HomeDataProvider>);
  await waitFor(() => expect(mockWrite.mock.calls.filter(([snapshot]) => snapshot.domain === 'devices')).toHaveLength(1));
  await fireEvent.press(screen.getByLabelText('Refresh'));
  await waitFor(() => expect(mockWrite.mock.calls.filter(([snapshot]) => snapshot.domain === 'rooms').length).toBeGreaterThanOrEqual(2));
  expect(mockWrite.mock.calls.filter(([snapshot]) => snapshot.domain === 'devices')).toHaveLength(1);
});

test('does not treat a reachable LAN as offline merely because internet is unavailable', async () => {
  jest.mocked(getNetworkStateAsync).mockResolvedValueOnce({ isConnected: true, isInternetReachable: false });
  mockRead.mockResolvedValue([]);
  mockSession = { ...mockSession, status: 'ready', client: createDemoClient() };
  await render(<HomeDataProvider><Probe /></HomeDataProvider>);
  await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent(/"loading":false/));
  const state = JSON.parse(screen.getByTestId('state').props.children);
  expect(state.offline).toBe(false);
  expect(state.devices).toContainEqual({ name: 'Living room lamp', power: 'on' });
});

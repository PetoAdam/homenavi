import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(tabs)/index';
import DevicesScreen from '@/app/(tabs)/devices';
import MapScreen from '@/app/(tabs)/map';
import AutomationsScreen from '@/app/(tabs)/automations';
import { ToastProvider } from '@/components/ui/Toast';
import { createDemoClient } from '@/demo/demoClient';
import type { CacheDomain, CacheSnapshot } from '@/lib/offlineCacheTypes';
import { sanitizeOfflineDomain } from '@/lib/offlineSanitize';
import { HomeDataProvider } from '@/state/HomeDataProvider';

const mockRead = jest.fn<() => Promise<CacheSnapshot[]>>();
const mockCache = { identity: { serverId: 'home', userId: 'user', role: 'resident', verifiedAt: Date.now() }, readAll: () => mockRead(), getUsage: async () => 1, pruneBefore: async () => {}, write: async () => {}, updateVerifiedAt: async () => {}, revoke: () => {}, close: async () => {} };
jest.mock('@/state/SessionProvider', () => ({ useSession: () => ({ status: 'offline-ready', client: null, offlineCache: mockCache, offlineCacheError: '', markUnauthorized: jest.fn(), retry: jest.fn(), getSessionEpoch: () => 0, user: { id: 'user', role: 'resident' }, profile: { id: 'home', baseUrl: 'https://home.example' } }) }));
jest.mock('expo-router', () => ({ router: { setParams: jest.fn(), navigate: jest.fn() }, useLocalSearchParams: () => ({}), useIsFocused: () => true }));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
async function open(element: React.ReactNode) {
  await render(<GestureHandlerRootView><SafeAreaProvider initialMetrics={metrics}><HomeDataProvider><ToastProvider>{element}</ToastProvider></HomeDataProvider></SafeAreaProvider></GestureHandlerRootView>);
}
beforeEach(async () => {
  const demo = createDemoClient();
  const responses: [CacheDomain, any][] = [['devices', await demo.listDevices()], ['ersDevices', await demo.listErsDevices()], ['groups', await demo.listErsGroups()], ['rooms', await demo.listErsRooms()], ['tags', await demo.listErsTags()], ['dashboard', await demo.getDashboard()], ['automations', await demo.listWorkflows()]];
  mockRead.mockResolvedValue(responses.map(([domain, response]) => ({ domain, savedAt: Date.now() - 300000, data: sanitizeOfflineDomain(domain, response.data) })));
});

test('cached dashboard and device controls are visibly read-only', async () => {
  const dashboard = await render(<GestureHandlerRootView><SafeAreaProvider initialMetrics={metrics}><HomeDataProvider><ToastProvider><HomeScreen /></ToastProvider></HomeDataProvider></SafeAreaProvider></GestureHandlerRootView>);
  expect(await screen.findByLabelText('Edit dashboard')).toBeDisabled();
  expect(screen.getByText(/Showing saved data/)).toBeTruthy();
  await dashboard.unmount();
  await open(<DevicesScreen />);
  expect(await screen.findByLabelText('Living room lamp power')).toBeDisabled();
  expect(screen.getByLabelText('Add device')).toBeDisabled();
});

test('offline map and automation screens block editing and execution', async () => {
  const map = await render(<GestureHandlerRootView><SafeAreaProvider initialMetrics={metrics}><HomeDataProvider><ToastProvider><MapScreen /></ToastProvider></HomeDataProvider></SafeAreaProvider></GestureHandlerRootView>);
  expect(await screen.findByLabelText('Edit map')).toBeDisabled();
  await map.unmount();
  await open(<AutomationsScreen />);
  await screen.findByText('Good morning');
  const run = screen.getAllByRole('button').find((button) => within(button).queryByText('Run now'));
  expect(run).toBeDisabled();
  expect(screen.getByLabelText('Add automation')).toBeDisabled();
  await fireEvent.press(screen.getByText('Good morning'));
  expect(screen.getByText('Workflow unavailable offline').parent).toBeDisabled();
});

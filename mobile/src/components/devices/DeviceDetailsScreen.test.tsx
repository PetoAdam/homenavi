import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { View as MockView } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as WebBrowser from 'expo-web-browser';

import { DeviceDetailsScreen } from './DeviceDetailsScreen';

const mockHistory = jest.fn<(_id: string, _params: Record<string, unknown>) => Promise<any>>();
const mockToast = jest.fn();
const mockParams = { id: 'zigbee/test', section: 'history' };
const mockHome = { devices: [{ key: 'zigbee/test', hdpId: 'zigbee/test', name: 'Lamp', roomName: 'Kitchen', protocol: 'zigbee', availability: 'available', raw: { manufacturer: 'Example' } }], offline: false };
const mockSession = { client: { listStatePoints: mockHistory }, profile: { baseUrl: 'https://home.example', demo: false } };
jest.mock('expo-router', () => ({ router: { back: jest.fn() }, useLocalSearchParams: () => mockParams }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({})) }));
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => mockHome }));
jest.mock('@/state/SessionProvider', () => ({ useSession: () => mockSession }));
jest.mock('@/components/ui/Toast', () => ({ useToast: () => mockToast }));
jest.mock('@/components/ui/Screen', () => ({ Screen: ({ children }: { children: React.ReactNode }) => <MockView>{children}</MockView> }));

const renderDetails = () => render(<GestureHandlerRootView><DeviceDetailsScreen /></GestureHandlerRootView>);

beforeEach(() => {
  mockHome.offline = false;
  mockParams.section = 'history';
  mockHistory.mockReset();
  mockHistory.mockResolvedValue({ success: true, data: { points: [
    { ts: '2026-01-01T01:00:00Z', payload: { state: { temperature: 22 } } },
    { ts: '2026-01-01T00:00:00Z', payload: '{"state":{"temperature":21}}' },
  ] } });
  jest.mocked(WebBrowser.openBrowserAsync).mockClear();
});

test('loads device history and opens the complete web configuration', async () => {
  await renderDetails();
  expect(await screen.findByLabelText('temperature history')).toBeTruthy();
  expect(screen.getByText('2 samples · most recent 22 °C')).toBeTruthy();
  expect(mockHistory).toHaveBeenCalledWith('zigbee/test', expect.objectContaining({ limit: 500, order: 'desc' }));
  await fireEvent.press(screen.getByText('7 days'));
  await waitFor(() => expect(mockHistory).toHaveBeenCalledTimes(2));
  await fireEvent.press(screen.getByText('Advanced'));
  await fireEvent.press(screen.getByText('Open advanced settings in web app'));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://home.example/devices/zigbee%2Ftest');
});

test('does not request history offline', async () => {
  mockHome.offline = true;
  await renderDetails();
  expect(screen.getByText('History is unavailable offline.')).toBeTruthy();
  expect(mockHistory).not.toHaveBeenCalled();
});

test('reports a history failure and allows retrying', async () => {
  mockHistory.mockResolvedValueOnce({ success: false, error: 'History unavailable' });
  await renderDetails();
  expect(await screen.findByText('History unavailable')).toBeTruthy();
  await fireEvent.press(screen.getByText('Retry history'));
  expect(await screen.findByLabelText('temperature history')).toBeTruthy();
  expect(mockHistory).toHaveBeenCalledTimes(2);
});

test('queries a validated custom local date range and chosen limit and order', async () => {
  await renderDetails();
  await screen.findByLabelText('temperature history');
  await fireEvent.press(screen.getByText('Custom'));
  await fireEvent.changeText(screen.getByLabelText('From (local)'), '2026-02-31 09:00');
  await fireEvent.press(screen.getByText('Run query'));
  expect(screen.getByText(/Enter valid local dates/)).toBeTruthy();
  expect(mockHistory).toHaveBeenCalledTimes(1);
  await fireEvent.changeText(screen.getByLabelText('From (local)'), '2026-02-01 09:00');
  await fireEvent.changeText(screen.getByLabelText('To (local)'), '2026-02-02 10:30');
  await fireEvent.changeText(screen.getByLabelText('Point limit'), '25');
  await fireEvent.press(screen.getByText('Oldest first'));
  await fireEvent.press(screen.getByText('Run query'));
  await waitFor(() => expect(mockHistory).toHaveBeenCalledTimes(2));
  expect(mockHistory).toHaveBeenLastCalledWith('zigbee/test', { from: new Date(2026, 1, 1, 9, 0).toISOString(), to: new Date(2026, 1, 2, 10, 30).toISOString(), limit: 25, order: 'asc' });
});

test('allows inspecting the nearest history sample', async () => {
  await renderDetails();
  const graph = await screen.findByLabelText('temperature history');
  await fireEvent(graph, 'layout', { nativeEvent: { layout: { width: 300 } } });
  await fireEvent.press(graph, { nativeEvent: { locationX: 10 } });
  expect(screen.getByText(/^Selected 21 °C ·/)).toBeTruthy();
});

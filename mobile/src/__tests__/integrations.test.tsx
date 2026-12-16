import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { View as MockView } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';

import MoreScreen from '@/app/(tabs)/more';
import SettingsScreen from '@/app/settings';

const mockToast = jest.fn();
const mockSetOfflineStorage = jest.fn<(enabled: boolean) => Promise<{ ok: boolean }>>();
const mockSignOut = jest.fn<() => Promise<boolean>>();
const mockChangeServer = jest.fn<() => Promise<void>>();
const mockClearOffline = jest.fn<() => Promise<{ ok: boolean; error?: string }>>();
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
const renderSettings = () => render(<GestureHandlerRootView><SafeAreaProvider initialMetrics={metrics}><SettingsScreen /></SafeAreaProvider></GestureHandlerRootView>);
let mockDemo = false;
jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({ type: 'dismiss' })), WebBrowserResultType: { DISMISS: 'dismiss' } }));
jest.mock('@/state/SessionProvider', () => ({
  useSession: () => ({ profile: { baseUrl: 'https://home.example/homenavi', demo: mockDemo }, user: { role: 'resident' }, signOut: mockSignOut, changeServer: mockChangeServer, clearOfflineCache: mockClearOffline, status: 'ready', offlineStorageEnabled: true, offlineCacheEnabled: true, setOfflineStorageEnabled: mockSetOfflineStorage }),
}));
jest.mock('@/state/HomeDataProvider', () => ({
  useHomeData: () => ({ integrations: [{ id: 'my integration', display_name: 'Example integration' }] }),
}));
jest.mock('@/components/ui/Toast', () => ({ useToast: () => mockToast }));
jest.mock('@/components/ui/Screen', () => ({ Screen: ({ children }: { children: React.ReactNode }) => <MockView>{children}</MockView> }));

beforeEach(() => {
  mockToast.mockClear();
  mockDemo = false;
  mockSetOfflineStorage.mockReset();
  mockSetOfflineStorage.mockResolvedValue({ ok: true });
  mockSignOut.mockReset().mockResolvedValue(true);
  mockChangeServer.mockReset().mockResolvedValue(undefined);
  mockClearOffline.mockReset().mockResolvedValue({ ok: true });
  jest.mocked(WebBrowser.openBrowserAsync).mockReset();
});

test('opens integrations under the selected server and explains separate sign in', async () => {
  jest.mocked(WebBrowser.openBrowserAsync).mockResolvedValue({ type: WebBrowser.WebBrowserResultType.DISMISS });
  await render(<MoreScreen />);
  expect(screen.getByText('Opens in browser · sign-in may be required')).toBeTruthy();
  await fireEvent.press(screen.getByText('Example integration'));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://home.example/homenavi/apps/my%20integration');
});

test('reports browser failures instead of silently ignoring them', async () => {
  jest.mocked(WebBrowser.openBrowserAsync).mockRejectedValue(new Error('Unavailable'));
  await render(<MoreScreen />);
  await fireEvent.press(screen.getByText('Example integration'));
  await waitFor(() => expect(mockToast).toHaveBeenCalledWith('The browser could not be opened.', 'error'));
});

test('the offline storage switch disables saving for this user', async () => {
  await renderSettings();
  await fireEvent.press(screen.getByRole('button', { name: 'Offline storage' }));
  const toggle = screen.getByRole('switch', { name: 'Save home data for offline use' });
  expect(toggle.props.accessibilityState.checked).toBe(true);
  await fireEvent.press(toggle);
  expect(mockSetOfflineStorage).toHaveBeenCalledWith(false);
});

test('explains why the demo does not save offline data', async () => {
  mockDemo = true;
  await renderSettings();
  expect(screen.getByText('Demo data is not saved')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Offline storage' }));
  expect(screen.getByText(/Connect to a real HomeNavi server to use offline storage/)).toBeTruthy();
  expect(screen.queryByRole('switch', { name: 'Save home data for offline use' })).toBeNull();
});

test('requires confirmation before signing out', async () => {
  await renderSettings();
  await fireEvent.press(screen.getByText('Sign out'));
  expect(mockSignOut).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Confirm sign out'));
  expect(mockSignOut).toHaveBeenCalledTimes(1);
});

test('requires confirmation to clear offline data and reports failures', async () => {
  mockClearOffline.mockResolvedValue({ ok: false, error: 'Could not clear data' });
  await renderSettings();
  await fireEvent.press(screen.getByRole('button', { name: 'Offline storage' }));
  await fireEvent.press(screen.getByText('Clear offline data'));
  expect(mockClearOffline).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Confirm clear offline data'));
  await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Could not clear data', 'error'));
});

test('allows canceling or confirming a server switch', async () => {
  await renderSettings();
  await fireEvent.press(screen.getByText('Switch server'));
  await fireEvent.press(screen.getByText('Cancel switching server'));
  expect(mockChangeServer).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Switch server'));
  await fireEvent.press(screen.getByText('Confirm switch server'));
  await waitFor(() => expect(mockChangeServer).toHaveBeenCalledTimes(1));
});

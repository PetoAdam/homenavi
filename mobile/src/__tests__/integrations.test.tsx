import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { View as MockView } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import MoreScreen from '@/app/(tabs)/more';

const mockToast = jest.fn();
const mockSetOfflineStorage = jest.fn<(enabled: boolean) => Promise<{ ok: boolean }>>();
let mockDemo = false;
jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({ type: 'dismiss' })), WebBrowserResultType: { DISMISS: 'dismiss' } }));
jest.mock('@/state/SessionProvider', () => ({
  useSession: () => ({ profile: { baseUrl: 'https://home.example/homenavi', demo: mockDemo }, user: { role: 'resident' }, signOut: jest.fn(), changeServer: jest.fn(), status: 'ready', offlineStorageEnabled: true, offlineCacheEnabled: true, setOfflineStorageEnabled: mockSetOfflineStorage }),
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
  await render(<MoreScreen />);
  const toggle = screen.getByRole('switch', { name: 'Save home data for offline use' });
  expect(toggle.props.accessibilityState.checked).toBe(true);
  await fireEvent.press(toggle);
  expect(mockSetOfflineStorage).toHaveBeenCalledWith(false);
});

test('explains why the demo does not save offline data', async () => {
  mockDemo = true;
  await render(<MoreScreen />);
  expect(screen.getByText('Demo data is not saved')).toBeTruthy();
  expect(screen.getByText(/Connect to a real HomeNavi server to use offline storage/)).toBeTruthy();
  expect(screen.queryByRole('switch', { name: 'Save home data for offline use' })).toBeNull();
});

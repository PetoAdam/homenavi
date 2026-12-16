import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { DeviceIdentityActions } from './DeviceIdentityActions';

const mockIcon = jest.fn<(_id: string, _icon: string) => Promise<any>>();
const mockDelete = jest.fn<(_id: string, _force: boolean) => Promise<any>>();
const mockRefresh = jest.fn<() => Promise<void>>();
const mockBack = jest.fn();
const mockToast = jest.fn();
const mockHome = { offline: false, refresh: mockRefresh };
const mockSession = { client: { setDeviceIcon: mockIcon, deleteDevice: mockDelete } };
const device = { hdpId: 'zigbee/test', name: 'Lamp', icon: 'light' };
jest.mock('expo-router', () => ({ router: { back: () => mockBack() } }));
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => mockHome }));
jest.mock('@/state/SessionProvider', () => ({ useSession: () => mockSession }));
jest.mock('@/components/ui/Toast', () => ({ useToast: () => mockToast }));

beforeEach(() => {
  mockHome.offline = false;
  mockIcon.mockReset().mockResolvedValue({ success: true });
  mockDelete.mockReset().mockResolvedValue({ success: true, status: 204 });
  mockRefresh.mockReset().mockResolvedValue(undefined);
  mockBack.mockClear();
  mockToast.mockClear();
});

test('chooses the automatic icon', async () => {
  await render(<DeviceIdentityActions device={device} />);
  await fireEvent.press(screen.getByText('Change device icon'));
  await fireEvent.press(screen.getByText('Automatic'));
  await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  expect(mockIcon).toHaveBeenCalledWith('zigbee/test', '');
});

test('requires confirmation and defaults to non-force deletion', async () => {
  await render(<DeviceIdentityActions device={device} />);
  await fireEvent.press(screen.getByText('Delete device'));
  expect(mockDelete).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Confirm delete device'));
  await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  expect(screen.queryByRole('alert')).toBeNull();
  await waitFor(() => expect(mockBack).toHaveBeenCalled());
  expect(mockDelete).toHaveBeenCalledWith('zigbee/test', false);
});

test('shows deletion failures without leaving the screen', async () => {
  mockDelete.mockResolvedValue({ success: false, error: 'Removal failed' });
  await render(<DeviceIdentityActions device={device} />);
  await fireEvent.press(screen.getByText('Delete device'));
  await fireEvent.press(screen.getByText('Confirm delete device'));
  expect(await screen.findByText('Removal failed')).toBeTruthy();
  expect(mockBack).not.toHaveBeenCalled();
});

test('prevents another deletion after an ambiguous network failure', async () => {
  mockDelete.mockResolvedValue({ success: false, error: 'Connection lost', networkError: true });
  await render(<DeviceIdentityActions device={device} />);
  await fireEvent.press(screen.getByText('Delete device'));
  await fireEvent.press(screen.getByText('Confirm delete device'));
  expect(await screen.findByText(/device may have been removed/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Confirm delete device' }).props.accessibilityState.disabled).toBe(true);
});

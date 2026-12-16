import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ConnectedApplications } from './ConnectedApplications';

const mockList = jest.fn<() => Promise<any>>();
const mockRevoke = jest.fn<(_id: string) => Promise<any>>();
const mockHome = { offline: false };
const mockSession = { client: { listOAuthConsents: mockList, revokeOAuthConsent: mockRevoke } };
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => mockHome }));
jest.mock('@/state/SessionProvider', () => ({ useSession: () => mockSession }));

beforeEach(() => {
  mockHome.offline = false;
  mockList.mockReset().mockResolvedValue({ success: true, data: { consents: [{ client_id: 'client-1', client_name: 'Example app', scopes: ['home.devices.read'] }] } });
  mockRevoke.mockReset().mockResolvedValue({ success: true });
});

test('shows granted permissions and requires confirmation to disconnect', async () => {
  await render(<ConnectedApplications />);
  expect(await screen.findByText('Example app')).toBeTruthy();
  expect(screen.getByText('• View devices and their current status')).toBeTruthy();
  await fireEvent.press(screen.getByText('Disconnect Example app'));
  expect(mockRevoke).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Confirm disconnect Example app'));
  await waitFor(() => expect(mockRevoke).toHaveBeenCalledWith('client-1'));
  expect(await screen.findByText('Application disconnected.')).toBeTruthy();
  expect(screen.queryByText('Example app')).toBeNull();
});

test('reports loading failures and retries', async () => {
  mockList.mockResolvedValueOnce({ success: false, error: 'Unavailable' });
  await render(<ConnectedApplications />);
  expect(await screen.findByText('Unavailable')).toBeTruthy();
  await fireEvent.press(screen.getByText('Retry connected applications'));
  expect(await screen.findByText('Example app')).toBeTruthy();
});

test('does not request connected applications while offline', async () => {
  mockHome.offline = true;
  await render(<ConnectedApplications />);
  expect(screen.getByText('Reconnect to view connected applications.')).toBeTruthy();
  expect(mockList).not.toHaveBeenCalled();
});

test('keeps the application visible when disconnection fails', async () => {
  mockRevoke.mockResolvedValue({ success: false, error: 'Cannot disconnect' });
  await render(<ConnectedApplications />);
  await screen.findByText('Example app');
  await fireEvent.press(screen.getByText('Disconnect Example app'));
  await fireEvent.press(screen.getByText('Confirm disconnect Example app'));
  expect(await screen.findByText('Cannot disconnect')).toBeTruthy();
  expect(screen.getByText('Example app')).toBeTruthy();
});

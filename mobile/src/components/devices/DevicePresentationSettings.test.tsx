import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { DevicePresentationSettings } from './DevicePresentationSettings';

const mockPatch = jest.fn<(_id: string, _patch: object) => Promise<any>>();
const mockRefresh = jest.fn<() => Promise<void>>();
const mockHome = { offline: false, refresh: mockRefresh };
const mockSession = { client: { patchErsDevice: mockPatch } };
const device = { ersId: 'device-1', raw: { inputs: [{ id: 'power', type: 'toggle', property: 'power', label: 'Power' }], state: { power: true } } };
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => mockHome }));
jest.mock('@/state/SessionProvider', () => ({ useSession: () => mockSession }));

beforeEach(() => {
  mockHome.offline = false;
  mockPatch.mockReset().mockResolvedValue({ success: true });
  mockRefresh.mockReset().mockResolvedValue(undefined);
});

test('saves a compatible control presentation', async () => {
  await render(<DevicePresentationSettings device={device} />);
  await fireEvent.press(screen.getByText('checkbox'));
  await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  expect(mockPatch).toHaveBeenCalledWith('device-1', { meta: { presentation: { controls: { power: 'checkbox' } } } });
});

test('shows save failures and prevents changes while offline', async () => {
  mockPatch.mockResolvedValue({ success: false, error: 'Permission denied' });
  const view = await render(<DevicePresentationSettings device={device} />);
  await fireEvent.press(screen.getByText('checkbox'));
  expect(await screen.findByText('Permission denied')).toBeTruthy();
  mockHome.offline = true;
  await view.rerender(<DevicePresentationSettings device={device} />);
  expect(screen.getByText('Reconnect to change presentation.')).toBeTruthy();
});

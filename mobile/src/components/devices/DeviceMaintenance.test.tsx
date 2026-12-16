import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { DeviceMaintenance } from './DeviceMaintenance';

const mockReconfigure = jest.fn<(_id: string, _payload: { mode: string }) => Promise<any>>();
const mockHome = { offline: false };
const mockSession = { client: { reconfigureDevice: mockReconfigure } };
const action = { id: 'interview', label: 'Reinterview', command: 'reconfigure', mode: 'interview' };
const device = { hdpId: 'zigbee/test', raw: { managementActions: [action], configuration: { ready: false, message: 'Incomplete' } } };
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => mockHome }));
jest.mock('@/state/SessionProvider', () => ({ useSession: () => mockSession }));

beforeEach(() => {
  mockHome.offline = false;
  mockReconfigure.mockReset().mockResolvedValue({ success: true, data: { correlation_id: 'corr-1', status: 'queued' } });
});

test('requires confirmation and follows the matching realtime result', async () => {
  const view = await render(<DeviceMaintenance device={device} />);
  await fireEvent.press(screen.getByText('Reinterview'));
  expect(mockReconfigure).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Confirm Reinterview'));
  expect(await screen.findByText(/queued. Waiting/)).toBeTruthy();
  expect(mockReconfigure).toHaveBeenCalledWith('zigbee/test', { mode: 'interview' });
  await view.rerender(<DeviceMaintenance device={{ ...device, raw: { ...device.raw, lastCommandResult: { corr: 'other', status: 'applied' } } }} />);
  expect(screen.getByText(/queued. Waiting/)).toBeTruthy();
  await view.rerender(<DeviceMaintenance device={{ ...device, raw: { ...device.raw, lastCommandResult: { corr: 'corr-1', status: 'applied' } } }} />);
  expect(screen.getByText(/completed successfully/)).toBeTruthy();
});

test('shows maintenance failures without reporting success', async () => {
  mockReconfigure.mockResolvedValue({ success: false, error: 'Adapter unavailable' });
  await render(<DeviceMaintenance device={device} />);
  await fireEvent.press(screen.getByText('Reinterview'));
  await fireEvent.press(screen.getByText('Confirm Reinterview'));
  await waitFor(() => expect(screen.getByText('Adapter unavailable')).toBeTruthy());
});

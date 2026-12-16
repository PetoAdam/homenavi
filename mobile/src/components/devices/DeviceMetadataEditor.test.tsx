import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { DeviceMetadataEditor } from './DeviceMetadataEditor';

const mockList = jest.fn<() => Promise<any>>();
const mockPatch = jest.fn<(_id: string, _patch: object) => Promise<any>>();
const mockTags = jest.fn<(_id: string, _tags: string[]) => Promise<any>>();
const mockRefresh = jest.fn<() => Promise<void>>();
const mockClose = jest.fn();
const mockToast = jest.fn();
const mockHome = { rooms: [{ id: 'kitchen', name: 'Kitchen' }], tags: [{ id: 'light', name: 'Lighting' }], offline: false, refresh: mockRefresh };
const mockSession = { client: { listErsDevices: mockList, patchErsDevice: mockPatch, setErsDeviceTags: mockTags } };
const device = { ersId: 'device-1', name: 'Lamp', roomId: '', tags: [], raw: { meta: { map: { favorite_fields: ['brightness'] } }, state: { on: true, brightness: 70, temperature: 20 } } };
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => mockHome }));
jest.mock('@/state/SessionProvider', () => ({ useSession: () => mockSession }));
jest.mock('@/components/ui/Toast', () => ({ useToast: () => mockToast }));

beforeEach(() => {
  mockHome.offline = false;
  mockClose.mockClear();
  mockToast.mockClear();
  mockRefresh.mockReset().mockResolvedValue(undefined);
  mockList.mockReset().mockResolvedValue({ success: true, data: [{ id: 'device-1', name: 'Lamp', room_id: null, tags: [], meta: device.raw.meta }] });
  mockPatch.mockReset().mockResolvedValue({ success: true });
  mockTags.mockReset().mockResolvedValue({ success: true });
});

test('saves only edited metadata and tags after checking current settings', async () => {
  await render(<DeviceMetadataEditor device={device} onClose={mockClose} />);
  await fireEvent.changeText(screen.getByLabelText('Device name'), ' Reading lamp ');
  await fireEvent.press(screen.getByText('Kitchen'));
  await fireEvent.press(screen.getByText('Lighting'));
  await fireEvent.press(screen.getByText('temperature'));
  await fireEvent.press(screen.getByText('Save device details'));
  await waitFor(() => expect(mockClose).toHaveBeenCalled());
  expect(mockPatch).toHaveBeenCalledWith('device-1', { name: 'Reading lamp', room_id: 'kitchen', meta: { map: { favorite_fields: ['brightness', 'temperature'] } } });
  expect(mockTags).toHaveBeenCalledWith('device-1', ['light']);
  expect(mockRefresh).toHaveBeenCalledTimes(1);
});

test('refuses to overwrite a concurrently edited room', async () => {
  mockList.mockResolvedValue({ success: true, data: [{ id: 'device-1', name: 'Lamp', room_id: 'other', tags: [], meta: device.raw.meta }] });
  await render(<DeviceMetadataEditor device={device} onClose={mockClose} />);
  await fireEvent.press(screen.getByText('Kitchen'));
  await fireEvent.press(screen.getByText('Save device details'));
  expect(await screen.findByText('Device settings changed elsewhere. Cancel and reopen this editor to load the latest settings.')).toBeTruthy();
  expect(mockPatch).not.toHaveBeenCalled();
  expect(mockTags).not.toHaveBeenCalled();
});

test('reports partial saves and refreshes when tag update fails', async () => {
  mockTags.mockResolvedValue({ success: false, error: 'Tag update failed' });
  await render(<DeviceMetadataEditor device={device} onClose={mockClose} />);
  await fireEvent.press(screen.getByText('Kitchen'));
  await fireEvent.press(screen.getByText('Lighting'));
  await fireEvent.press(screen.getByText('Save device details'));
  expect(await screen.findByText(/Tag update failed.*Some changes may already have been saved/)).toBeTruthy();
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  expect(mockClose).not.toHaveBeenCalled();
});

test('does not make requests while offline', async () => {
  mockHome.offline = true;
  await render(<DeviceMetadataEditor device={device} onClose={mockClose} />);
  expect(screen.getByText('Reconnect to save changes.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Save device details' }).props.accessibilityState.disabled).toBe(true);
  expect(mockList).not.toHaveBeenCalled();
});

test('clears legacy favorite aliases when clearing favorite fields', async () => {
  const legacyDevice = { ...device, raw: { ...device.raw, meta: { map: { favoriteField: 'brightness' } } } };
  mockList.mockResolvedValue({ success: true, data: [{ id: 'device-1', name: 'Lamp', room_id: null, tags: [], meta: legacyDevice.raw.meta }] });
  await render(<DeviceMetadataEditor device={legacyDevice} onClose={mockClose} />);
  await fireEvent.press(screen.getByText('brightness'));
  await fireEvent.press(screen.getByText('Save device details'));
  await waitFor(() => expect(mockClose).toHaveBeenCalled());
  expect(mockPatch).toHaveBeenCalledWith('device-1', { meta: { map: { favoriteField: null, favorite_fields: null } } });
});

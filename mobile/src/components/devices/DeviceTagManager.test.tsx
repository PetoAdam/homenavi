import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { DeviceTagManager } from './DeviceTagManager';

const mockCreate = jest.fn<(_payload: { name: string }) => Promise<any>>();
const mockDelete = jest.fn<(_id: string) => Promise<any>>();
const mockRefresh = jest.fn<() => Promise<void>>();
const mockCreated = jest.fn();
const mockDeleted = jest.fn();
const mockHome = { tags: [{ id: 'tag-1', name: 'Lighting' }], offline: false, refresh: mockRefresh };
const mockSession = { client: { createErsTag: mockCreate, deleteErsTag: mockDelete } };
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => mockHome }));
jest.mock('@/state/SessionProvider', () => ({ useSession: () => mockSession }));

beforeEach(() => {
  mockHome.offline = false;
  mockCreate.mockReset().mockResolvedValue({ success: true, data: { id: 'new-tag' } });
  mockDelete.mockReset().mockResolvedValue({ success: true });
  mockRefresh.mockReset().mockResolvedValue(undefined);
  mockCreated.mockClear();
  mockDeleted.mockClear();
});

test('creates and selects a tag', async () => {
  await render(<DeviceTagManager onCreated={mockCreated} onDeleted={mockDeleted} onClose={jest.fn()} />);
  await fireEvent.changeText(screen.getByLabelText('New tag name'), '  Garden  ');
  await fireEvent.press(screen.getByText('Create tag'));
  await waitFor(() => expect(mockCreated).toHaveBeenCalledWith('new-tag'));
  expect(mockCreate).toHaveBeenCalledWith({ name: 'Garden' });
  expect(mockRefresh).toHaveBeenCalled();
});

test('requires confirmation before deleting a tag globally', async () => {
  await render(<DeviceTagManager onCreated={mockCreated} onDeleted={mockDeleted} onClose={jest.fn()} />);
  await fireEvent.press(screen.getByText('Delete Lighting'));
  expect(screen.getByText(/removes it from all devices/)).toBeTruthy();
  expect(mockDelete).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Confirm delete Lighting'));
  await waitFor(() => expect(mockDeleted).toHaveBeenCalledWith('tag-1'));
  expect(mockDelete).toHaveBeenCalledWith('tag-1');
});

test('reports server failure', async () => {
  mockDelete.mockResolvedValue({ success: false, error: 'Not allowed' });
  await render(<DeviceTagManager onCreated={mockCreated} onDeleted={mockDeleted} onClose={jest.fn()} />);
  await fireEvent.press(screen.getByText('Delete Lighting'));
  await fireEvent.press(screen.getByText('Confirm delete Lighting'));
  expect(await screen.findByText('Not allowed')).toBeTruthy();
  expect(mockDeleted).not.toHaveBeenCalled();
});

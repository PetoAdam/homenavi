import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ProfileIdentity } from './ProfileIdentity';

const mockPatch = jest.fn<(_id: string, _patch: { first_name: string; last_name: string }) => Promise<any>>();
const mockGenerate = jest.fn<() => Promise<any>>();
const mockUpload = jest.fn<(_form: FormData) => Promise<any>>();
const mockPicker = jest.fn<(_options: object) => Promise<any>>();
const mockRefresh = jest.fn<() => Promise<{ ok: boolean; error?: string }>>();
const mockHome = { offline: false };
const mockEpoch = jest.fn<() => number>();
const mockSession = { client: { patchUser: mockPatch, generateAvatar: mockGenerate, uploadProfilePicture: mockUpload }, user: { id: 'user-1', first_name: 'Alex', last_name: 'Example', email: 'alex@example.test', user_name: 'alex' }, profile: { baseUrl: 'https://home.example', demo: false }, refreshUser: mockRefresh, getSessionEpoch: mockEpoch };
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => mockHome }));
jest.mock('@/state/SessionProvider', () => ({ useSession: () => mockSession }));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: (options: object) => mockPicker(options) }));

beforeEach(() => {
  mockHome.offline = false;
  mockSession.profile.demo = false;
  mockPatch.mockReset().mockResolvedValue({ success: true });
  mockGenerate.mockReset().mockResolvedValue({ success: true });
  mockRefresh.mockReset().mockResolvedValue({ ok: true });
  mockUpload.mockReset().mockResolvedValue({ success: true });
  mockPicker.mockReset().mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///cache/photo.jpg', width: 100, height: 100, mimeType: 'image/jpeg', fileSize: 1024 }] });
  mockEpoch.mockReset().mockReturnValue(1);
});

test('validates and saves the profile through the account API', async () => {
  await render(<ProfileIdentity />);
  await fireEvent.press(screen.getByText('Edit profile'));
  await fireEvent.changeText(screen.getByLabelText('First name'), '  ');
  await fireEvent.press(screen.getByText('Save profile'));
  expect(screen.getByText('First and last names are required.')).toBeTruthy();
  expect(mockPatch).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('First name'), '  Sam  ');
  await fireEvent.press(screen.getByText('Save profile'));
  await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  expect(mockPatch).toHaveBeenCalledWith('user-1', { first_name: 'Sam', last_name: 'Example' });
  expect(await screen.findByText('Profile updated.')).toBeTruthy();
});

test('reports when a saved profile cannot be refreshed', async () => {
  mockRefresh.mockResolvedValue({ ok: false, error: 'Connection lost' });
  await render(<ProfileIdentity />);
  await fireEvent.press(screen.getByText('Edit profile'));
  await fireEvent.press(screen.getByText('Save profile'));
  expect(await screen.findByText('Profile saved, but Connection lost')).toBeTruthy();
});

test('does not allow profile changes while offline', async () => {
  mockHome.offline = true;
  await render(<ProfileIdentity />);
  expect(screen.getByRole('button', { name: 'Edit profile' }).props.accessibilityState.disabled).toBe(true);
  expect(mockPatch).not.toHaveBeenCalled();
});

test('uploads a selected photo and refreshes the account', async () => {
  await render(<ProfileIdentity />);
  await fireEvent.press(screen.getByLabelText('Choose profile photo'));
  await waitFor(() => expect(mockUpload).toHaveBeenCalledTimes(1));
  expect(mockUpload.mock.calls[0][0]).toBeInstanceOf(FormData);
  expect(await screen.findByText('Profile photo updated.')).toBeTruthy();
  expect(mockRefresh).toHaveBeenCalled();
});

test('does not upload a canceled or oversized selection', async () => {
  mockPicker.mockResolvedValueOnce({ canceled: true, assets: null }).mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///photo.jpg', width: 100, height: 100, mimeType: 'image/jpeg', fileSize: 6 * 1024 * 1024 }] });
  await render(<ProfileIdentity />);
  await fireEvent.press(screen.getByLabelText('Choose profile photo'));
  expect(mockUpload).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText('Choose profile photo'));
  expect(await screen.findByText('Choose an image no larger than 5 MB.')).toBeTruthy();
  expect(mockUpload).not.toHaveBeenCalled();
});

test('previews demo photos without uploading', async () => {
  mockSession.profile.demo = true;
  await render(<ProfileIdentity />);
  await fireEvent.press(screen.getByLabelText('Choose profile photo'));
  expect(await screen.findByText('Photo previewed in the demo; it was not uploaded.')).toBeTruthy();
  expect(mockUpload).not.toHaveBeenCalled();
});

test('does not upload a photo selected for an expired session', async () => {
  mockEpoch.mockReturnValueOnce(1).mockReturnValueOnce(2);
  await render(<ProfileIdentity />);
  await fireEvent.press(screen.getByLabelText('Choose profile photo'));
  expect(await screen.findByText('Your session changed. Select the photo again.')).toBeTruthy();
  expect(mockUpload).not.toHaveBeenCalled();
});

test('does not refresh another session after saving a profile', async () => {
  mockEpoch.mockReturnValueOnce(1).mockReturnValueOnce(2);
  await render(<ProfileIdentity />);
  await fireEvent.press(screen.getByText('Edit profile'));
  await fireEvent.press(screen.getByText('Save profile'));
  expect(await screen.findByText('Your session changed after the profile was saved.')).toBeTruthy();
  expect(mockRefresh).not.toHaveBeenCalled();
});

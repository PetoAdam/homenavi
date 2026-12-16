import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { View as MockView } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import PeopleScreen from '@/app/people';

const mockList = jest.fn<(_params: { q: string; page: number; pageSize: number }) => Promise<any>>();
const mockRole = jest.fn<(_id: string, _role: string) => Promise<any>>();
const mockLock = jest.fn<(_id: string, _lock: boolean) => Promise<any>>();
const mockRefreshUser = jest.fn<() => Promise<{ ok: boolean }>>();
const mockHome = { offline: false };
const mockSession = { user: { id: 'admin', role: 'admin' }, profile: { baseUrl: 'https://home.example' }, client: { listUsers: mockList, setUserRole: mockRole, setUserLockout: mockLock }, refreshUser: mockRefreshUser, getSessionEpoch: () => 1 };
const person = { id: 'person-1', first_name: 'Jamie', last_name: 'Example', user_name: 'jamie', email: 'jamie@example.test', role: 'user', email_confirmed: true, lockout_enabled: false, profile_picture_url: '/api/profile-pictures/users/person-1?v=1' };
jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => mockHome }));
jest.mock('@/state/SessionProvider', () => ({ useSession: () => mockSession }));
jest.mock('@/components/ui/Screen', () => ({ Screen: ({ children }: { children: React.ReactNode }) => <MockView>{children}</MockView> }));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
function Wrapper({ children }: { children: ReactNode }) {
  return <GestureHandlerRootView><SafeAreaProvider initialMetrics={metrics}>{children}</SafeAreaProvider></GestureHandlerRootView>;
}
const renderPeople = () => render(<PeopleScreen />, { wrapper: Wrapper });

beforeEach(() => {
  mockHome.offline = false;
  mockSession.user.role = 'admin';
  mockList.mockReset().mockResolvedValue({ success: true, data: { users: [person], page: 1, page_size: 20, total: 1, total_pages: 1 } });
  mockRole.mockReset().mockResolvedValue({ success: true });
  mockLock.mockReset().mockResolvedValue({ success: true });
  mockRefreshUser.mockReset().mockResolvedValue({ ok: true });
});

test('requires confirmation before changing roles and lockouts', async () => {
  await renderPeople();
  await fireEvent.press(await screen.findByLabelText('Jamie Example, user, active'));
  await fireEvent.press(screen.getByText('resident'));
  expect(mockRole).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Confirm account change'));
  await waitFor(() => expect(mockRole).toHaveBeenCalledWith('person-1', 'resident'));
  await screen.findByText('Role updated.');
  await fireEvent.press(await screen.findByLabelText('Jamie Example, user, active'));
  await fireEvent.press(screen.getByText('Lock account'));
  expect(mockLock).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Confirm account change'));
  await waitFor(() => expect(mockLock).toHaveBeenCalledWith('person-1', true));
});

test('searches as text changes and reports request errors', async () => {
  await renderPeople();
  await screen.findByText('Jamie Example');
  mockList.mockResolvedValueOnce({ success: false, error: 'Directory unavailable' });
  await fireEvent.changeText(screen.getByLabelText('Search people'), 'Jamie');
  expect(await screen.findByText('Directory unavailable')).toBeTruthy();
  expect(mockList).toHaveBeenLastCalledWith({ q: 'Jamie', page: 1, pageSize: 20 });
  await fireEvent.press(screen.getByText('Retry people'));
  expect(await screen.findByText('Jamie Example')).toBeTruthy();
});

test('limits resident actions and avoids network requests offline', async () => {
  mockSession.user.role = 'resident';
  const view = await renderPeople();
  await fireEvent.press(await screen.findByLabelText('Jamie Example, user, active'));
  expect(screen.getByText('resident')).toBeTruthy();
  expect(screen.queryByText('admin')).toBeNull();
  expect(screen.queryByText('Lock account')).toBeNull();
  mockHome.offline = true;
  mockList.mockClear();
  await view.rerender(<PeopleScreen />);
  expect(screen.getByText('Reconnect to manage people. Account details are not stored offline.')).toBeTruthy();
  expect(mockList).not.toHaveBeenCalled();
});

test('does not load the directory for an unauthorized user', async () => {
  mockSession.user.role = 'user';
  await renderPeople();
  expect(screen.getByText('You do not have permission to view people.')).toBeTruthy();
  expect(mockList).not.toHaveBeenCalled();
});

test('does not overwrite a concurrently changed account', async () => {
  await renderPeople();
  await fireEvent.press(await screen.findByLabelText('Jamie Example, user, active'));
  await fireEvent.press(screen.getByText('resident'));
  mockList.mockResolvedValueOnce({ success: true, data: { users: [{ ...person, role: 'admin' }], page: 1, page_size: 20, total: 1, total_pages: 1 } });
  await fireEvent.press(screen.getByText('Confirm account change'));
  expect(await screen.findByText('This account changed elsewhere. Review the latest details before trying again.')).toBeTruthy();
  expect(mockRole).not.toHaveBeenCalled();
});

test('ignores a stale directory response after searching', async () => {
  let resolveFirst: (value: any) => void = () => {};
  mockList.mockReset()
    .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
    .mockResolvedValueOnce({ success: true, data: { users: [], page: 1, page_size: 20, total: 0, total_pages: 0 } });
  await renderPeople();
  await fireEvent.changeText(screen.getByLabelText('Search people'), 'nobody');
  expect(await screen.findByText('No people found')).toBeTruthy();
  await act(async () => { resolveFirst({ success: true, data: { users: [person], page: 1, page_size: 20, total: 1, total_pages: 1 } }); await Promise.resolve(); });
  expect(screen.queryByText('Jamie Example')).toBeNull();
});

test('debounces typing and clears the search without polling', async () => {
  await renderPeople();
  await screen.findByText('Jamie Example');
  jest.useFakeTimers();
  try {
    await fireEvent.changeText(screen.getByLabelText('Search people'), 'J');
    await fireEvent.changeText(screen.getByLabelText('Search people'), 'Ja');
    await fireEvent.changeText(screen.getByLabelText('Search people'), 'Jam');
    await act(async () => { jest.advanceTimersByTime(299); });
    expect(mockList).toHaveBeenCalledTimes(1);
    await act(async () => { jest.advanceTimersByTime(1); await Promise.resolve(); });
    expect(mockList).toHaveBeenCalledTimes(2);
    expect(mockList).toHaveBeenLastCalledWith({ q: 'Jam', page: 1, pageSize: 20 });
    await act(async () => { jest.advanceTimersByTime(10000); });
    expect(mockList).toHaveBeenCalledTimes(2);
    await fireEvent.press(screen.getByLabelText('Clear search'));
    await act(async () => { jest.advanceTimersByTime(300); await Promise.resolve(); });
    expect(mockList).toHaveBeenLastCalledWith({ q: '', page: 1, pageSize: 20 });
  } finally { jest.useRealTimers(); }
});

test('returns to the first page when a new search is entered', async () => {
  mockList.mockImplementation(async ({ page }) => ({ success: true, data: { users: [person], page, page_size: 20, total: 25, total_pages: 2 } }));
  await renderPeople();
  await fireEvent.press(await screen.findByText('Next'));
  await waitFor(() => expect(mockList).toHaveBeenLastCalledWith({ q: '', page: 2, pageSize: 20 }));
  await fireEvent.changeText(screen.getByLabelText('Search people'), 'Jamie');
  await waitFor(() => expect(mockList).toHaveBeenLastCalledWith({ q: 'Jamie', page: 1, pageSize: 20 }));
});

test('cancels a pending search when leaving the screen', async () => {
  const view = await renderPeople();
  await screen.findByText('Jamie Example');
  jest.useFakeTimers();
  try {
    await fireEvent.changeText(screen.getByLabelText('Search people'), 'new search');
    await view.unmount();
    await act(async () => { jest.advanceTimersByTime(300); });
    expect(mockList).toHaveBeenCalledTimes(1);
  } finally { jest.useRealTimers(); }
});

test('shows the server photo and falls back to initials when it fails', async () => {
  await renderPeople();
  const image = await screen.findByLabelText('Jamie Example profile photo');
  expect(image.props.source.uri).toBe('https://home.example/api/profile-pictures/users/person-1?v=1');
  await fireEvent(image, 'error');
  expect(screen.getByText('JE')).toBeTruthy();
  expect(screen.getByLabelText('Jamie Example profile photo unavailable')).toBeTruthy();
});

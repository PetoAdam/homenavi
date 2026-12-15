import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { getNetworkStateAsync } from 'expo-network';

import { saveServerProfile, wasLocallySignedOut } from '@/lib/serverProfileStore';
import type { CacheMarker, OfflineCache } from '@/lib/offlineCacheTypes';
import { SessionProvider, useSession } from './SessionProvider';

const mockProfile = { id: 'home-1', displayName: 'Home', baseUrl: 'https://home.example', authMode: 'native-cookie', auth: { password: true, passwordReset: false, google: false, twoFactorMethods: [] }, features: {} };
const mockMarker: CacheMarker = { serverId: 'home-1', userId: 'user-1', databaseName: 'db', state: 'active' };
const mockGetBootstrap = jest.fn<() => Promise<any>>();
const mockGetMe = jest.fn<() => Promise<any>>();
const mockValidate = jest.fn<() => Promise<any>>();
const mockLogout = jest.fn<() => Promise<any>>();
const mockLoginStart = jest.fn<(email: string, password: string) => Promise<any>>();
const mockLoginFinish = jest.fn<(userId: string, code: string, recoveryCode?: boolean) => Promise<any>>();
const mockGoogleExchange = jest.fn<(payload: { code: string; code_verifier: string; redirect_uri: string }) => Promise<any>>();
const mockGoogleSupported = jest.fn<() => boolean>();
const mockReadMarker = jest.fn<() => Promise<CacheMarker | null>>();
const mockClear = jest.fn<(...args: any[]) => Promise<void>>();
const mockUnlockOffline = jest.fn<(marker: CacheMarker) => Promise<OfflineCache>>();
const mockUnlockOnline = jest.fn<(marker: CacheMarker, role: 'resident' | 'admin') => Promise<OfflineCache>>();
const mockReadPreference = jest.fn<(serverId: string, userId: string) => Promise<boolean>>();
const mockWritePreference = jest.fn<(serverId: string, userId: string, enabled: boolean) => Promise<void>>();
const mockRevoke = jest.fn();
const mockClose = jest.fn<() => Promise<void>>();
const mockCache: OfflineCache = {
  identity: { serverId: 'home-1', userId: 'user-1', role: 'resident', verifiedAt: Date.now() },
  readAll: async () => [{ domain: 'rooms', savedAt: Date.now(), data: [{ id: 'r', name: 'Room', meta: { map: {} } }] }],
  getUsage: async () => 1,
  pruneBefore: async () => {},
  write: async () => {},
  updateVerifiedAt: async () => {},
  revoke: mockRevoke,
  close: mockClose,
};

jest.mock('@/lib/offlineAccess', () => ({
  readOfflineMarker: () => mockReadMarker(),
  clearOfflineAccess: (...args: any[]) => mockClear(...args),
  openOfflineAccess: (marker: CacheMarker) => mockUnlockOffline(marker),
  openOnlineAccess: (marker: CacheMarker, role: 'resident' | 'admin') => mockUnlockOnline(marker, role),
  readOfflineStorageEnabled: (serverId: string, userId: string) => mockReadPreference(serverId, userId),
  writeOfflineStorageEnabled: (serverId: string, userId: string, enabled: boolean) => mockWritePreference(serverId, userId, enabled),
  enableOfflineAccess: jest.fn(),
}));
jest.mock('@/lib/pkce', () => ({
  ...jest.requireActual<typeof import('@/lib/pkce')>('@/lib/pkce'),
  createPkcePair: async () => ({ verifier: 'v'.repeat(64), challenge: 'c'.repeat(43) }),
  supportsMobileGoogleSignIn: () => mockGoogleSupported(),
}));
jest.mock('@/shared/core', () => ({
  ...jest.requireActual<typeof import('@/shared/core')>('@/shared/core'),
  createHomenaviClient: () => ({ getBootstrap: mockGetBootstrap, validateServer: mockValidate, getMe: mockGetMe, logout: mockLogout, loginStart: mockLoginStart, loginFinish: mockLoginFinish, exchangeGoogleMobileCode: mockGoogleExchange }),
}));

function Probe() {
  const session = useSession();
  const [validation, setValidation] = useState('');
  const [google, setGoogle] = useState('');
  return <View>
    <Text testID="session-status">{session.status}</Text>
    <Text testID="offline-available">{String(session.offlineAvailable)}</Text>
    <Text testID="cache-open">{String(!!session.offlineCache)}</Text>
    <Text testID="storage-enabled">{String(session.offlineStorageEnabled)}</Text>
    <Text testID="client-open">{String(!!session.client)}</Text>
    <Text testID="session-error">{session.error || session.offlineCacheError}</Text>
    <Text testID="cache-error">{session.offlineCacheError}</Text>
    <Text testID="validation">{validation}</Text>
    <Text testID="google">{google}</Text>
    <Pressable accessibilityLabel="Validate server" onPress={() => { void session.validateServer('https://home.example').then((result) => setValidation(result.ok ? 'valid' : result.error || 'failed')); }} />
    <Pressable accessibilityLabel="Unlock cached home" onPress={() => void session.viewOffline()} />
    <Pressable accessibilityLabel="Clear cache" onPress={() => void session.clearOfflineCache()} />
    <Pressable accessibilityLabel="Disable storage" onPress={() => void session.setOfflineStorageEnabled(false)} />
    <Pressable accessibilityLabel="Enable storage" onPress={() => void session.setOfflineStorageEnabled(true)} />
    <Pressable accessibilityLabel="Google login" onPress={() => { void session.signInWithGoogle().then((result) => setGoogle(result.ok ? 'signed-in' : result.error || 'failed')); }} />
    <Pressable accessibilityLabel="Start two factor" onPress={() => void session.signIn('test@example.com', 'test')} />
    <Pressable accessibilityLabel="Enter verification code" onPress={() => void session.finishTwoFactor('123456')} />
    <Pressable accessibilityLabel="Enter recovery code" onPress={() => void session.finishTwoFactor('abcdefghijklmnop')} />
    <Pressable accessibilityLabel="Sign out" onPress={() => void session.signOut()} />
  </View>;
}

beforeEach(async () => {
  (SecureStore as unknown as { __store: Map<string, string> }).__store.clear();
  await saveServerProfile(mockProfile);
  mockGetBootstrap.mockReset(); mockValidate.mockReset(); mockGetMe.mockReset(); mockLogout.mockReset(); mockReadMarker.mockReset(); mockClear.mockReset(); mockUnlockOffline.mockReset(); mockUnlockOnline.mockReset(); mockRevoke.mockReset(); mockClose.mockReset();
  mockReadMarker.mockResolvedValue(mockMarker);
  mockReadPreference.mockReset(); mockReadPreference.mockResolvedValue(true);
  mockWritePreference.mockReset(); mockWritePreference.mockResolvedValue();
  mockGoogleExchange.mockReset(); mockGoogleExchange.mockResolvedValue({ success: true, status: 200 });
  mockLoginStart.mockReset(); mockLoginFinish.mockReset();
  mockGoogleSupported.mockReset(); mockGoogleSupported.mockReturnValue(true);
  jest.mocked(WebBrowser.openAuthSessionAsync).mockReset();
  mockClear.mockResolvedValue();
  mockUnlockOffline.mockResolvedValue(mockCache);
  mockUnlockOnline.mockResolvedValue(mockCache);
  mockClose.mockResolvedValue();
  mockLogout.mockResolvedValue({ success: true, status: 200 });
  jest.mocked(getNetworkStateAsync).mockResolvedValue({ isConnected: true, isInternetReachable: true });
});

test.each([
  { button: 'Enter verification code', code: '123456', recovery: false },
  { button: 'Enter recovery code', code: 'abcdefghijklmnop', recovery: true },
])('sends the correct backend two-factor format for $button', async ({ button, code, recovery }) => {
  mockGetBootstrap.mockResolvedValue({ success: true, status: 200, data: { schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'home-1', api_version: '1' }, origin: { canonical_url: 'https://home.example' } } });
  mockGetMe.mockResolvedValue({ success: true, status: 200, data: { id: 'user-1', role: 'resident' } });
  mockLoginStart.mockResolvedValue({ success: true, data: { '2fa_required': true, user_id: 'user-1', '2fa_type': 'totp' } });
  mockLoginFinish.mockResolvedValue({ success: true, status: 200 });
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('ready'));
  await fireEvent.press(screen.getByLabelText('Start two factor'));
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('two-factor'));
  await fireEvent.press(screen.getByLabelText(button));
  await waitFor(() => expect(mockLoginFinish).toHaveBeenCalledWith('user-1', code, recovery));
});

test('Google sign-in rejects an invalid callback and exchanges a valid code with its verifier', async () => {
  await saveServerProfile({ ...mockProfile, auth: { ...mockProfile.auth, google: true } });
  mockGetBootstrap.mockResolvedValue({ success: true, status: 200, data: { schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'home-1', api_version: '1' }, origin: { canonical_url: 'https://home.example' } } });
  mockGetMe.mockResolvedValue({ success: true, status: 200, data: { id: 'user-1', role: 'resident' } });
  jest.mocked(WebBrowser.openAuthSessionAsync).mockResolvedValueOnce({ type: 'success', url: 'https://evil.example/callback?code=bad' });
  jest.mocked(WebBrowser.openAuthSessionAsync).mockResolvedValueOnce({ type: 'success', url: 'homenavi://auth/callback?code=once' });
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('ready'));
  await fireEvent.press(screen.getByLabelText('Google login'));
  await waitFor(() => expect(screen.getByTestId('google')).toHaveTextContent(/invalid callback/));
  expect(mockGoogleExchange).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText('Google login'));
  await waitFor(() => expect(screen.getByTestId('google')).toHaveTextContent('signed-in'));
  expect(mockGoogleExchange).toHaveBeenCalledWith({ code: 'once', code_verifier: 'v'.repeat(64), redirect_uri: 'homenavi://auth/callback' });
});

test('Google sign-in does not exchange a callback after sign-out', async () => {
  await saveServerProfile({ ...mockProfile, auth: { ...mockProfile.auth, google: true } });
  mockGetBootstrap.mockResolvedValue({ success: true, status: 200, data: { schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'home-1', api_version: '1' }, origin: { canonical_url: 'https://home.example' } } });
  mockGetMe.mockResolvedValue({ success: true, status: 200, data: { id: 'user-1', role: 'resident' } });
  let finish!: (value: { type: 'success'; url: string }) => void;
  jest.mocked(WebBrowser.openAuthSessionAsync).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('ready'));
  await fireEvent.press(screen.getByLabelText('Google login'));
  await waitFor(() => expect(finish).toBeDefined());
  await fireEvent.press(screen.getByLabelText('Sign out'));
  await act(async () => { finish({ type: 'success', url: 'homenavi://auth/callback?code=once' }); });
  await waitFor(() => expect(screen.getByTestId('google')).toHaveTextContent(/session changed/));
  expect(mockGoogleExchange).not.toHaveBeenCalled();
});

test('Google sign-in reports unsupported builds and browser failures', async () => {
  await saveServerProfile({ ...mockProfile, auth: { ...mockProfile.auth, google: true } });
  mockGetBootstrap.mockResolvedValue({ success: true, status: 200, data: { schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'home-1', api_version: '1' }, origin: { canonical_url: 'https://home.example' } } });
  mockGetMe.mockResolvedValue({ success: true, status: 200, data: { id: 'user-1', role: 'resident' } });
  mockGoogleSupported.mockReturnValue(false);
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('ready'));
  await fireEvent.press(screen.getByLabelText('Google login'));
  await waitFor(() => expect(screen.getByTestId('google')).toHaveTextContent(/development or release build/));
  expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
  mockGoogleSupported.mockReturnValue(true);
  jest.mocked(WebBrowser.openAuthSessionAsync).mockRejectedValueOnce(new Error('Unavailable'));
  await fireEvent.press(screen.getByLabelText('Google login'));
  await waitFor(() => expect(screen.getByTestId('google')).toHaveTextContent(/could not be opened/));
});

test('rejects mismatched and missing mobile validation responses during server setup', async () => {
  mockGetBootstrap.mockResolvedValue({ success: true, status: 200, data: { schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'home-1', api_version: '1' }, origin: { canonical_url: 'https://home.example' } } });
  mockGetMe.mockResolvedValue({ success: true, status: 200, data: { id: 'user-1', role: 'resident' } });
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('ready'));
  mockValidate.mockResolvedValueOnce({ success: true, status: 200, data: { schema: 'homenavi.mobile.validation.v1', server_id: 'other', ok: true, compatible: true } });
  await fireEvent.press(screen.getByLabelText('Validate server'));
  await waitFor(() => expect(screen.getByTestId('validation')).toHaveTextContent(/identity changed/));
  mockValidate.mockResolvedValueOnce({ success: false, status: 404 });
  await fireEvent.press(screen.getByLabelText('Validate server'));
  await waitFor(() => expect(screen.getByTestId('validation')).toHaveTextContent(/not a HomeNavi server/));
  mockValidate.mockResolvedValueOnce({ success: true, status: 200, data: { schema: 'homenavi.mobile.validation.v1', server_id: 'home-1', ok: true, compatible: true } });
  await fireEvent.press(screen.getByLabelText('Validate server'));
  await waitFor(() => expect(screen.getByTestId('validation')).toHaveTextContent('valid'));
});

test('automatically opens a read-only cached home after a timeout', async () => {
  mockGetBootstrap.mockResolvedValue({ success: false, status: 0, networkError: true, timedOut: true });
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('offline-ready'));
  expect(mockUnlockOffline).toHaveBeenCalledWith(mockMarker);
  expect(screen.getByTestId('client-open')).toHaveTextContent('false');
  expect(screen.getByTestId('cache-open')).toHaveTextContent('true');
});

test('does not offer cached data for an ambiguous TLS/network failure', async () => {
  mockGetBootstrap.mockResolvedValue({ success: false, status: 0, networkError: true, timedOut: false });
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('unreachable'));
  expect(screen.getByTestId('offline-available')).toHaveTextContent('false');
  await fireEvent.press(screen.getByLabelText('Unlock cached home'));
  expect(mockUnlockOffline).not.toHaveBeenCalled();
});

test('opens cached data when Wi-Fi is connected but internet and server are unreachable', async () => {
  jest.mocked(getNetworkStateAsync).mockResolvedValue({ isConnected: true, isInternetReachable: false });
  mockGetBootstrap.mockResolvedValue({ success: false, status: 0, networkError: true });
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('offline-ready'));
});

test('reports an offline storage failure and allows a retry', async () => {
  jest.mocked(getNetworkStateAsync).mockResolvedValue({ isConnected: false, isInternetReachable: false });
  mockGetBootstrap.mockResolvedValue({ success: false, status: 0, networkError: true });
  mockUnlockOffline.mockRejectedValueOnce(new Error('Storage unavailable.'));
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('cache-error')).toHaveTextContent('Storage unavailable.'));
  expect(screen.getByTestId('session-status')).toHaveTextContent('unreachable');
  expect(screen.getByTestId('cache-open')).toHaveTextContent('false');
  await fireEvent.press(screen.getByLabelText('Unlock cached home'));
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('offline-ready'));
});

test('invalidates cached data if a known server address identifies a different installation', async () => {
  mockGetBootstrap.mockResolvedValue({ success: true, status: 200, data: { schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'another-home', api_version: '1' }, origin: { canonical_url: 'https://home.example' } } });
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('unreachable'));
  await waitFor(() => expect(mockClear).toHaveBeenCalled());
  expect(mockGetMe).not.toHaveBeenCalled();
  expect(screen.getByTestId('offline-available')).toHaveTextContent('false');
});

test('denied access removes the local scope and never offers offline data', async () => {
  mockGetBootstrap.mockResolvedValue({ success: true, status: 200, data: { schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'home-1', api_version: '1' }, origin: { canonical_url: 'https://home.example' } } });
  mockGetMe.mockResolvedValue({ success: false, status: 403 });
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('forbidden'));
  await waitFor(() => expect(mockClear).toHaveBeenCalled());
  expect(await wasLocallySignedOut()).toBe(true);
  expect(screen.getByTestId('offline-available')).toHaveTextContent('false');
});

test('clearing while a cache open is in flight closes the stale cache', async () => {
  let resolve!: (cache: OfflineCache) => void;
  mockGetBootstrap.mockResolvedValue({ success: true, status: 200, data: { schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'home-1', api_version: '1' }, origin: { canonical_url: 'https://home.example' } } });
  mockGetMe.mockResolvedValue({ success: true, status: 200, data: { id: 'user-1', role: 'resident' } });
  mockUnlockOnline.mockImplementationOnce(() => new Promise((finish) => { resolve = finish; }));
  const replacementCache = { ...mockCache, close: jest.fn(async () => {}) };
  mockUnlockOnline.mockResolvedValue(replacementCache);
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('ready'));
  await waitFor(() => expect(mockUnlockOnline).toHaveBeenCalled());
  await fireEvent.press(screen.getByLabelText('Clear cache'));
  await waitFor(() => expect(mockClear).toHaveBeenCalled());
  await act(async () => { resolve(mockCache); });
  await waitFor(() => expect(mockClose).toHaveBeenCalled());
  expect(replacementCache.close).not.toHaveBeenCalled();
});

test('disabling while a cache open is in flight cannot reopen it', async () => {
  let resolve!: (cache: OfflineCache) => void;
  mockGetBootstrap.mockResolvedValue({ success: true, status: 200, data: { schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'home-1', api_version: '1' }, origin: { canonical_url: 'https://home.example' } } });
  mockGetMe.mockResolvedValue({ success: true, status: 200, data: { id: 'user-1', role: 'resident' } });
  mockUnlockOnline.mockImplementationOnce(() => new Promise((finish) => { resolve = finish; }));
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('ready'));
  await waitFor(() => expect(mockUnlockOnline).toHaveBeenCalled());
  await fireEvent.press(screen.getByLabelText('Disable storage'));
  await waitFor(() => expect(screen.getByTestId('storage-enabled')).toHaveTextContent('false'));
  expect(mockWritePreference).toHaveBeenCalledWith('home-1', 'user-1', false);
  await act(async () => { resolve(mockCache); });
  await waitFor(() => expect(mockClose).toHaveBeenCalled());
  expect(screen.getByTestId('cache-open')).toHaveTextContent('false');
  expect(mockUnlockOnline).toHaveBeenCalledTimes(1);
});

test('reports preference write failures without claiming storage is disabled', async () => {
  mockGetBootstrap.mockResolvedValue({ success: true, status: 200, data: { schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'home-1', api_version: '1' }, origin: { canonical_url: 'https://home.example' } } });
  mockGetMe.mockResolvedValue({ success: true, status: 200, data: { id: 'user-1', role: 'resident' } });
  mockWritePreference.mockRejectedValueOnce(new Error('Preference could not be saved'));
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('cache-open')).toHaveTextContent('true'));
  await fireEvent.press(screen.getByLabelText('Disable storage'));
  await waitFor(() => expect(screen.getByTestId('cache-error')).toHaveTextContent('Preference could not be saved'));
  expect(screen.getByTestId('storage-enabled')).toHaveTextContent('true');
  expect(mockClear).not.toHaveBeenCalled();
});

test('cleans up a failed disable before re-enabling storage', async () => {
  mockGetBootstrap.mockResolvedValue({ success: true, status: 200, data: { schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'home-1', api_version: '1' }, origin: { canonical_url: 'https://home.example' } } });
  mockGetMe.mockResolvedValue({ success: true, status: 200, data: { id: 'user-1', role: 'resident' } });
  mockClear.mockRejectedValueOnce(new Error('Deletion failed'));
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('cache-open')).toHaveTextContent('true'));
  await fireEvent.press(screen.getByLabelText('Disable storage'));
  await waitFor(() => expect(screen.getByTestId('cache-error')).toHaveTextContent('Deletion failed'));
  expect(screen.getByTestId('storage-enabled')).toHaveTextContent('false');
  await fireEvent.press(screen.getByLabelText('Enable storage'));
  await waitFor(() => expect(screen.getByTestId('storage-enabled')).toHaveTextContent('true'));
  expect(mockClear).toHaveBeenCalledTimes(2);
  expect(mockWritePreference).toHaveBeenLastCalledWith('home-1', 'user-1', true);
});

test('offline sign-out removes local access even when the server cannot be notified', async () => {
  mockGetBootstrap.mockResolvedValue({ success: false, status: 0, networkError: true, timedOut: true });
  mockLogout.mockResolvedValue({ success: false, status: 0, networkError: true });
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('offline-ready'));
  await fireEvent.press(screen.getByLabelText('Sign out'));
  await waitFor(() => expect(screen.getByTestId('session-status')).toHaveTextContent('needs-login'));
  await waitFor(() => expect(screen.getByTestId('session-error')).toHaveTextContent(/server could not be notified/));
  expect(await wasLocallySignedOut()).toBe(true);
  expect(mockRevoke).toHaveBeenCalled();
  expect(mockClear).toHaveBeenCalled();
});

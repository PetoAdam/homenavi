import { beforeEach, expect, jest, test } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';

import { clearOfflineAccess, enableOfflineAccess, readOfflineMarker, openOfflineAccess, readOfflineStorageEnabled, writeOfflineStorageEnabled } from './offlineAccess';
import { type OfflineCache } from './offlineCacheTypes';

let mockIdentity = { serverId: 'home', userId: 'user', role: 'resident' as const, verifiedAt: Date.now() };
const mockRevoke = jest.fn();
const mockClose = jest.fn(async () => {});
const mockDelete = jest.fn(async (_name: string) => {});
const mockOpen = jest.fn(async (_marker: unknown, identity?: typeof mockIdentity): Promise<OfflineCache> => ({
  identity: identity || mockIdentity,
  readAll: async () => [],
  getUsage: async () => 0,
  pruneBefore: async () => {},
  write: async () => {},
  updateVerifiedAt: async () => {},
  revoke: mockRevoke,
  close: mockClose,
}));

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: async (_algorithm: string, value: string) => value.includes('other') ? 'c'.repeat(64) : 'a'.repeat(64),
  getRandomBytesAsync: async (count: number) => new Uint8Array(count).fill(5),
}));
jest.mock('@/lib/offlineDatabase', () => ({
  openOfflineDatabase: (...args: Parameters<typeof mockOpen>) => mockOpen(...args),
  deleteOfflineDatabase: (...args: Parameters<typeof mockDelete>) => mockDelete(...args),
}));

beforeEach(() => {
  (SecureStore as unknown as { __store: Map<string, string> }).__store.clear();
  jest.mocked(SecureStore.canUseBiometricAuthentication).mockClear();
  mockIdentity = { serverId: 'home', userId: 'user', role: 'resident', verifiedAt: Date.now() };
  mockRevoke.mockClear(); mockClose.mockClear(); mockDelete.mockClear(); mockOpen.mockClear();
});

test('creates a scoped cache without biometric authentication, including default server IDs', async () => {
  const cache = await enableOfflineAccess('key-derived', 'user', 'resident');
  const marker = await readOfflineMarker();
  if (!marker) throw new Error('Missing fixture marker');
  expect(marker).toMatchObject({ serverId: 'key-derived', userId: 'user', state: 'active' });
  expect(SecureStore.canUseBiometricAuthentication).not.toHaveBeenCalled();
  expect(mockOpen).toHaveBeenCalledWith(marker, expect.objectContaining({ serverId: 'key-derived' }));
  await clearOfflineAccess(cache, { serverId: 'other', userId: 'user' });
  expect(await readOfflineMarker()).toMatchObject({ state: 'active' });
  await clearOfflineAccess(null, { serverId: 'key-derived', userId: 'user' });
  expect(await readOfflineMarker()).toBeNull();
  expect(mockDelete).toHaveBeenCalledTimes(1);
});

test('opens saved data without a seven-day authorization deadline', async () => {
  await enableOfflineAccess('home', 'user', 'resident');
  const marker = await readOfflineMarker();
  if (!marker) throw new Error('Missing fixture marker');
  mockIdentity.verifiedAt = Date.now() - 365 * 24 * 60 * 60 * 1000;
  const cache = await openOfflineAccess(marker);
  expect(cache.identity).toEqual(mockIdentity);
  await cache.close();
});

test('persists the native preference separately for each user and server', async () => {
  expect(await readOfflineStorageEnabled('home', 'user')).toBe(true);
  await writeOfflineStorageEnabled('home', 'user', false);
  expect(await readOfflineStorageEnabled('home', 'user')).toBe(false);
  expect(await readOfflineStorageEnabled('other-home', 'user')).toBe(true);
  expect(await readOfflineStorageEnabled('home', 'other-user')).toBe(true);
  await writeOfflineStorageEnabled('home', 'user', true);
  expect(await readOfflineStorageEnabled('home', 'user')).toBe(true);
});

test('cleans up failed SQLite initialization without enabling offline access', async () => {
  mockOpen.mockRejectedValueOnce(new Error('SQLite unavailable'));
  await expect(enableOfflineAccess('home', 'user', 'resident')).rejects.toThrow('SQLite unavailable');
  expect(await readOfflineMarker()).toBeNull();
  expect(mockDelete).toHaveBeenCalledTimes(1);
});

test('removes a previous encrypted cache and its key without requesting biometrics', async () => {
  const hash = 'a'.repeat(64);
  const legacy = { serverId: 'home', userId: 'user', databaseName: `homenavi-cache-${hash}.db`, keyName: `homenavi.offline.${hash}`, state: 'active' };
  await SecureStore.setItemAsync('homenavi.offline.marker.v1', JSON.stringify(legacy));
  await SecureStore.setItemAsync(legacy.keyName, 'old-key');
  await enableOfflineAccess('home', 'user', 'resident');
  expect(mockDelete).toHaveBeenCalledWith(legacy.databaseName);
  expect(await SecureStore.getItemAsync('homenavi.offline.marker.v1')).toBeNull();
  expect(await SecureStore.getItemAsync(legacy.keyName)).toBeNull();
  expect(jest.mocked(SecureStore.deleteItemAsync)).toHaveBeenCalledWith(legacy.keyName, { keychainService: 'homenavi.offline.key.v1' });
  expect(await readOfflineMarker()).toMatchObject({ state: 'active', databaseName: `homenavi-cache-v2-${hash}.db` });
});

test('keeps the previous cache revoked if migration cleanup fails, then retries', async () => {
  const hash = 'a'.repeat(64);
  const legacy = { serverId: 'home', userId: 'user', databaseName: `homenavi-cache-${hash}.db`, keyName: `homenavi.offline.${hash}`, state: 'active' };
  await SecureStore.setItemAsync('homenavi.offline.marker.v1', JSON.stringify(legacy));
  mockDelete.mockRejectedValueOnce(new Error('Deletion failed'));
  await expect(enableOfflineAccess('home', 'user', 'resident')).rejects.toThrow('Deletion failed');
  expect(JSON.parse((await SecureStore.getItemAsync('homenavi.offline.marker.v1'))!)).toMatchObject({ state: 'revoked' });
  expect(await readOfflineMarker()).toBeNull();
  await enableOfflineAccess('home', 'user', 'resident');
  expect(await SecureStore.getItemAsync('homenavi.offline.marker.v1')).toBeNull();
  expect(await readOfflineMarker()).toMatchObject({ state: 'active' });
});

test('leaves a revoked marker after a cleanup failure so clearing can be retried', async () => {
  const cache = await enableOfflineAccess('home', 'user', 'resident');
  mockDelete.mockRejectedValueOnce(new Error('Deletion failed'));
  await expect(clearOfflineAccess(cache)).rejects.toThrow('Deletion failed');
  const marker = await readOfflineMarker();
  expect(marker?.state).toBe('revoked');
  if (!marker) throw new Error('Missing fixture marker');
  await expect(openOfflineAccess(marker)).rejects.toThrow('removed');
  await clearOfflineAccess();
  expect(await readOfflineMarker()).toBeNull();
});

test('deletes an open cache even if its marker was already removed', async () => {
  const cache = await enableOfflineAccess('home', 'user', 'resident');
  const marker = await readOfflineMarker();
  if (!marker) throw new Error('Missing fixture marker');
  await SecureStore.deleteItemAsync('homenavi.offline.marker.v2');
  await clearOfflineAccess(cache, { serverId: 'home', userId: 'user' });
  expect(mockClose).toHaveBeenCalled();
  expect(mockDelete).toHaveBeenCalledWith(marker.databaseName);
});

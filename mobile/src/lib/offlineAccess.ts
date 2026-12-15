import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { deleteOfflineDatabase, openOfflineDatabase } from './offlineDatabase';
import { MAX_CACHE_DATA_AGE_MS, type CacheIdentity, type CacheMarker, type OfflineCache } from './offlineCacheTypes';

const MARKER_KEY = 'homenavi.offline.marker.v2';
const LEGACY_MARKER_KEY = 'homenavi.offline.marker.v1';

async function markerFor(serverId: string, userId: string): Promise<CacheMarker> {
  const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, JSON.stringify([serverId, userId]));
  return { serverId, userId, databaseName: `homenavi-cache-v2-${hash}.db`, state: 'active' };
}

async function preferenceKey(serverId: string, userId: string): Promise<string> {
  if (!serverId || !userId) throw new Error('Offline storage preference identity is invalid.');
  const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, JSON.stringify([serverId, userId]));
  return `homenavi.offline.disabled.${hash}`;
}

export async function readOfflineStorageEnabled(serverId: string, userId: string): Promise<boolean> {
  if (Platform.OS === 'web') throw new Error('Offline storage is only available on native devices.');
  const value = await SecureStore.getItemAsync(await preferenceKey(serverId, userId));
  if (value === null) return true;
  if (value === 'disabled') return false;
  throw new Error('Offline storage preference is invalid.');
}

export async function writeOfflineStorageEnabled(serverId: string, userId: string, enabled: boolean): Promise<void> {
  if (Platform.OS === 'web') throw new Error('Offline storage is only available on native devices.');
  const key = await preferenceKey(serverId, userId);
  if (enabled) await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, 'disabled');
}

export async function readOfflineMarker(): Promise<CacheMarker | null> {
  if (Platform.OS === 'web') return null;
  const raw = await SecureStore.getItemAsync(MARKER_KEY);
  if (!raw) return null;
  let marker: unknown;
  try { marker = JSON.parse(raw); } catch { throw new Error('Offline cache settings are invalid.'); }
  if (!marker || typeof marker !== 'object') throw new Error('Offline cache settings are invalid.');
  const value = marker as Partial<CacheMarker>;
  if (typeof value.serverId !== 'string' || !value.serverId || typeof value.userId !== 'string' || !value.userId || !['active', 'revoked'].includes(value.state || '')) throw new Error('Offline cache settings are invalid.');
  const expected = await markerFor(value.serverId, value.userId);
  if (value.databaseName !== expected.databaseName) throw new Error('Offline cache settings do not match this account.');
  return { ...expected, state: value.state === 'active' ? 'active' : 'revoked' };
}

async function clearLegacyAccess(expected?: { serverId: string; userId: string }) {
  if (Platform.OS === 'web') return;
  const raw = await SecureStore.getItemAsync(LEGACY_MARKER_KEY);
  if (!raw) return;
  let marker: unknown;
  try { marker = JSON.parse(raw); } catch { throw new Error('Previous offline cache settings are invalid.'); }
  if (!marker || typeof marker !== 'object') throw new Error('Previous offline cache settings are invalid.');
  const value = marker as { serverId?: unknown; userId?: unknown; databaseName?: unknown; keyName?: unknown; state?: unknown };
  if (typeof value.serverId !== 'string' || !value.serverId || typeof value.userId !== 'string' || !value.userId || !['active', 'revoked'].includes(String(value.state))) throw new Error('Previous offline cache settings are invalid.');
  const scope = await markerFor(value.serverId, value.userId);
  const legacyName = scope.databaseName.replace('homenavi-cache-v2-', 'homenavi-cache-');
  const legacyKey = `homenavi.offline.${legacyName.slice('homenavi-cache-'.length, -'.db'.length)}`;
  if (value.databaseName !== legacyName || value.keyName !== legacyKey) throw new Error('Previous offline cache settings do not match this account.');
  if (expected && (value.serverId !== expected.serverId || value.userId !== expected.userId)) return;
  await SecureStore.setItemAsync(LEGACY_MARKER_KEY, JSON.stringify({ ...value, state: 'revoked' }));
  await SecureStore.deleteItemAsync(legacyKey, { keychainService: 'homenavi.offline.key.v1' });
  await deleteOfflineDatabase(legacyName);
  await SecureStore.deleteItemAsync(LEGACY_MARKER_KEY);
}

export async function clearOfflineAccess(cache?: OfflineCache | null, expected?: { serverId: string; userId: string }) {
  cache?.revoke();
  const marker = await readOfflineMarker();
  if (!marker) {
    await cache?.close();
    if (cache && (!expected || (cache.identity.serverId === expected.serverId && cache.identity.userId === expected.userId))) {
      await deleteOfflineDatabase((await markerFor(cache.identity.serverId, cache.identity.userId)).databaseName);
    }
    await clearLegacyAccess(expected);
    return;
  }
  if (expected && (marker.serverId !== expected.serverId || marker.userId !== expected.userId)) { await cache?.close(); return; }
  await SecureStore.setItemAsync(MARKER_KEY, JSON.stringify({ ...marker, state: 'revoked' }));
  await cache?.close();
  await deleteOfflineDatabase(marker.databaseName);
  await SecureStore.deleteItemAsync(MARKER_KEY);
  await clearLegacyAccess(expected);
}

export async function enableOfflineAccess(serverId: string, userId: string, role: 'resident' | 'admin'): Promise<OfflineCache> {
  if (Platform.OS === 'web') throw new Error('Offline storage is only available on native devices.');
  if (!serverId || !userId) throw new Error('Offline cache identity is invalid.');
  if (await readOfflineMarker()) throw new Error('Clear the existing offline cache before enabling it again.');
  await clearLegacyAccess();
  const marker = await markerFor(serverId, userId);
  const identity: CacheIdentity = { serverId, userId, role, verifiedAt: Date.now() };
  let cache: OfflineCache | undefined;
  try {
    await SecureStore.setItemAsync(MARKER_KEY, JSON.stringify({ ...marker, state: 'revoked' }));
    cache = await openOfflineDatabase(marker, identity);
    await SecureStore.setItemAsync(MARKER_KEY, JSON.stringify(marker));
    return cache;
  } catch (error) {
    cache?.revoke();
    await cache?.close();
    await deleteOfflineDatabase(marker.databaseName);
    await SecureStore.deleteItemAsync(MARKER_KEY);
    throw error;
  }
}

export async function openOfflineAccess(marker: CacheMarker): Promise<OfflineCache> {
  if (marker.state !== 'active') throw new Error('Offline access was removed.');
  return openOfflineDatabase(marker);
}

export async function openOnlineAccess(marker: CacheMarker, role: 'resident' | 'admin'): Promise<OfflineCache> {
  if (marker.state !== 'active') throw new Error('Offline access was removed.');
  const cache = await openOfflineDatabase(marker);
  try { const now = Date.now(); await cache.updateVerifiedAt(now, role); await cache.pruneBefore(now - MAX_CACHE_DATA_AGE_MS); return cache; }
  catch (error) { await cache.close(); throw error; }
}

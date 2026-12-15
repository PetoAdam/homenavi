import type { CacheIdentity, CacheMarker, OfflineCache } from './offlineCacheTypes';

export async function openOfflineDatabase(_marker: CacheMarker, _identity?: CacheIdentity): Promise<OfflineCache> {
  throw new Error('Offline storage is unavailable on this platform.');
}

export async function deleteOfflineDatabase(_databaseName: string): Promise<void> {
  throw new Error('Offline storage is unavailable on this platform.');
}

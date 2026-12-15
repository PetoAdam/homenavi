export const CACHE_DOMAINS = ['devices', 'ersDevices', 'groups', 'rooms', 'tags', 'dashboard', 'automations'] as const;
export type CacheDomain = typeof CACHE_DOMAINS[number];
export type CacheSnapshot = { domain: CacheDomain; savedAt: number; data: unknown };
export type CacheIdentity = { serverId: string; userId: string; role: 'resident' | 'admin'; verifiedAt: number };
export type CacheMarker = { serverId: string; userId: string; databaseName: string; state: 'active' | 'revoked' };
export type OfflineCache = {
  identity: CacheIdentity;
  readAll(): Promise<CacheSnapshot[]>;
  getUsage(): Promise<number>;
  pruneBefore(cutoff: number): Promise<void>;
  write(snapshot: CacheSnapshot): Promise<void>;
  updateVerifiedAt(time: number, role: 'resident' | 'admin'): Promise<void>;
  close(): Promise<void>;
  revoke(): void;
};

export const MAX_CACHE_DATA_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;
export const MAX_CACHE_BYTES = 20 * 1024 * 1024;

export function isCacheDomain(value: string): value is CacheDomain {
  return (CACHE_DOMAINS as readonly string[]).includes(value);
}

export function isSnapshotCurrent(savedAt: number, now = Date.now()) {
  return Number.isFinite(savedAt) && savedAt > 0 && savedAt <= now && now - savedAt <= MAX_CACHE_DATA_AGE_MS;
}

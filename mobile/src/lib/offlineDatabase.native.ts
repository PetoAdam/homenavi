import * as SQLite from 'expo-sqlite';

import { isCacheDomain, MAX_CACHE_BYTES, MAX_SNAPSHOT_BYTES, type CacheIdentity, type CacheMarker, type CacheSnapshot, type OfflineCache } from './offlineCacheTypes';

const SCHEMA_VERSION = 1;
const validDatabaseName = (name: string) => /^homenavi-cache-(?:v2-)?[a-f0-9]{64}\.db$/.test(name);
function utf8Size(value: string) {
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length && value.charCodeAt(i + 1) >= 0xdc00 && value.charCodeAt(i + 1) <= 0xdfff) { bytes += 4; i += 1; }
    else bytes += 3;
  }
  return bytes;
}

function assertIdentity(value: unknown): asserts value is CacheIdentity {
  if (!value || typeof value !== 'object') throw new Error('Offline cache identity is invalid.');
  const identity = value as Partial<CacheIdentity>;
  if (typeof identity.serverId !== 'string' || !identity.serverId || typeof identity.userId !== 'string' || !identity.userId || !['resident', 'admin'].includes(identity.role || '') || !Number.isFinite(identity.verifiedAt)) throw new Error('Offline cache identity is invalid.');
}

export async function openOfflineDatabase(marker: CacheMarker, identity?: CacheIdentity): Promise<OfflineCache> {
  if (!validDatabaseName(marker.databaseName)) throw new Error('Offline cache name is invalid.');
  const db = await SQLite.openDatabaseAsync(marker.databaseName, { useNewConnection: true });
  try {
    await db.getFirstAsync('SELECT count(*) AS count FROM sqlite_master');
    await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
    const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if (!version || version.user_version > SCHEMA_VERSION) throw new Error('This offline cache was created by a newer app version.');
    if (version.user_version === 0) {
      if (!identity) throw new Error('Offline cache has no verified identity.');
      assertIdentity(identity);
      await db.withTransactionAsync(async () => {
        await db.execAsync('CREATE TABLE cache_identity (id INTEGER PRIMARY KEY CHECK(id = 1), server_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, verified_at INTEGER NOT NULL); CREATE TABLE cache_snapshot (domain TEXT PRIMARY KEY, version INTEGER NOT NULL, saved_at INTEGER NOT NULL, payload TEXT NOT NULL); PRAGMA user_version = 1;');
        await db.runAsync('INSERT INTO cache_identity (id, server_id, user_id, role, verified_at) VALUES (1, ?, ?, ?, ?)', identity.serverId, identity.userId, identity.role, identity.verifiedAt);
      });
    }
    const row = await db.getFirstAsync<{ server_id: string; user_id: string; role: 'resident' | 'admin'; verified_at: number }>('SELECT server_id, user_id, role, verified_at FROM cache_identity WHERE id = 1');
    const stored = row && { serverId: row.server_id, userId: row.user_id, role: row.role, verifiedAt: row.verified_at };
    assertIdentity(stored);
    if (stored.serverId !== marker.serverId || stored.userId !== marker.userId) throw new Error('Offline cache belongs to another account or server.');

    let active = true;
    let closed = false;
    let closing: Promise<void> | null = null;
    let queue: Promise<void> = Promise.resolve();
    const run = <T,>(operation: () => Promise<T>): Promise<T> => {
      const task = queue.then(async () => {
        if (!active || closed) throw new Error('Offline cache is locked.');
        const result = await operation();
        if (!active || closed) throw new Error('Offline cache is locked.');
        return result;
      });
      queue = task.then(() => undefined, () => undefined);
      return task;
    };
    const cache: OfflineCache = {
      identity: stored,
      readAll: () => run(async () => {
        const rows = await db.getAllAsync<{ domain: string; version: number; saved_at: number; payload: string }>('SELECT domain, version, saved_at, payload FROM cache_snapshot');
        return rows.map((entry) => {
          if (!isCacheDomain(entry.domain) || entry.version !== 1 || !Number.isFinite(entry.saved_at) || entry.saved_at <= 0 || utf8Size(entry.payload) > MAX_SNAPSHOT_BYTES) throw new Error('An offline snapshot is invalid or unsupported.');
          let data: unknown;
          try { data = JSON.parse(entry.payload); } catch { throw new Error('An offline snapshot is corrupted. Clear offline data and try again.'); }
          return { domain: entry.domain, savedAt: entry.saved_at, data };
        });
      }),
      getUsage: () => run(async () => {
        const row = await db.getFirstAsync<{ bytes: number }>('SELECT COALESCE(SUM(length(CAST(payload AS BLOB))), 0) AS bytes FROM cache_snapshot');
        return row?.bytes || 0;
      }),
      pruneBefore: (cutoff) => run(async () => {
        if (!Number.isFinite(cutoff) || cutoff <= 0) throw new Error('Offline retention cutoff is invalid.');
        await db.runAsync('DELETE FROM cache_snapshot WHERE saved_at < ?', cutoff);
      }),
      write: (snapshot: CacheSnapshot) => run(async () => {
        if (!isCacheDomain(snapshot.domain) || !Number.isFinite(snapshot.savedAt) || snapshot.savedAt <= 0) throw new Error('Offline snapshot metadata is invalid.');
        const payload = JSON.stringify(snapshot.data);
        if (typeof payload !== 'string' || utf8Size(payload) > MAX_SNAPSHOT_BYTES) throw new Error('Offline snapshot exceeds the storage limit.');
        await db.withTransactionAsync(async () => {
          const current = await db.getFirstAsync<{ saved_at: number }>('SELECT saved_at FROM cache_snapshot WHERE domain = ?', snapshot.domain);
          if (current && current.saved_at > snapshot.savedAt) return;
          const size = await db.getFirstAsync<{ bytes: number }>('SELECT COALESCE(SUM(length(CAST(payload AS BLOB))), 0) AS bytes FROM cache_snapshot WHERE domain <> ?', snapshot.domain);
          if ((size?.bytes || 0) + utf8Size(payload) > MAX_CACHE_BYTES) throw new Error('Offline cache is full.');
          await db.runAsync('INSERT OR REPLACE INTO cache_snapshot (domain, version, saved_at, payload) VALUES (?, 1, ?, ?)', snapshot.domain, snapshot.savedAt, payload);
        });
      }),
      updateVerifiedAt: (time, role) => run(async () => {
        if (!Number.isFinite(time) || time <= 0 || !['resident', 'admin'].includes(role)) throw new Error('Offline authorization is invalid.');
        await db.runAsync('UPDATE cache_identity SET verified_at = ?, role = ? WHERE id = 1', time, role);
        cache.identity = { ...cache.identity, verifiedAt: time, role };
      }),
      revoke: () => { active = false; },
      close: async () => {
        active = false;
        if (closed) return;
        if (!closing) {
          closing = (async () => { await queue; await db.closeAsync(); closed = true; })();
        }
        try { await closing; } finally { if (!closed) closing = null; }
      },
    };
    return cache;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

export async function deleteOfflineDatabase(databaseName: string) {
  if (!validDatabaseName(databaseName)) throw new Error('Offline cache name is invalid.');
  try {
    await SQLite.deleteDatabaseAsync(databaseName);
  } catch (error) {
    const missing = (value: unknown, depth = 0): boolean => {
      if (!value || typeof value !== 'object' || depth > 4) return false;
      const entry = value as { code?: unknown; message?: unknown; cause?: unknown };
      return entry.code === 'ERR_DATABASE_NOT_FOUND'
        || (entry.code === 'E_SQLITE_DELETE_DATABASE' && typeof entry.message === 'string' && /Database .+ not found/i.test(entry.message))
        || missing(entry.cause, depth + 1);
    };
    if (!missing(error)) throw error;
    // Expo only removes SQLite sidecars when the main file exists.
    const empty = await SQLite.openDatabaseAsync(databaseName, { useNewConnection: true });
    await empty.closeAsync();
    await SQLite.deleteDatabaseAsync(databaseName);
  }
}

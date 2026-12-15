import { beforeEach, expect, jest, test } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { deleteOfflineDatabase, openOfflineDatabase } from './offlineDatabase.native';

let mockDb;
let mockClosed = false;
let mockStatements = [];
let mockDeleteError;
let mockDeleteCalls = 0;
let mockDatabasePath = ':memory:';
let mockCloseFailures = 0;

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => {
    mockDb = new (require('node:sqlite').DatabaseSync)(mockDatabasePath);
    mockClosed = false;
    return {
      execAsync: async (sql) => {
        mockStatements.push(sql);
        mockDb.exec(sql);
      },
      getFirstAsync: async (sql, ...args) => {
        mockStatements.push(sql);
        return mockDb.prepare(sql).get(...args) || null;
      },
      getAllAsync: async (sql, ...args) => mockDb.prepare(sql).all(...args),
      runAsync: async (sql, ...args) => mockDb.prepare(sql).run(...args),
      withTransactionAsync: async (action) => {
        mockDb.exec('BEGIN');
        try { await action(); mockDb.exec('COMMIT'); }
        catch (error) { mockDb.exec('ROLLBACK'); throw error; }
      },
      closeAsync: async () => {
        if (mockCloseFailures > 0) { mockCloseFailures -= 1; throw new Error('Close failed'); }
        mockDb.close(); mockClosed = true;
      },
    };
  },
  deleteDatabaseAsync: async () => {
    mockDeleteCalls += 1;
    if (mockDeleteError) { const error = mockDeleteError; mockDeleteError = null; throw error; }
  },
}));

const marker = { serverId: 'home', userId: 'user', databaseName: `homenavi-cache-v2-${'a'.repeat(64)}.db`, state: 'active' };
const identity = { serverId: 'home', userId: 'user', role: 'resident', verifiedAt: 1000 };

beforeEach(() => { mockClosed = false; mockStatements = []; mockDeleteError = null; mockDeleteCalls = 0; mockDatabasePath = ':memory:'; mockCloseFailures = 0; });

test('opens ordinary SQLite without SQLCipher or a key', async () => {
  const cache = await openOfflineDatabase(marker, identity);
  expect(mockStatements.join('\n')).not.toMatch(/PRAGMA (key|cipher_version)/i);
  await cache.close();
});

test('migrates real SQLite, stores validated snapshots and rejects stale writes', async () => {
  const cache = await openOfflineDatabase(marker, identity);
  expect(cache.identity).toEqual(identity);
  await cache.write({ domain: 'rooms', savedAt: 2000, data: [{ id: 'one', name: 'Room' }] });
  await cache.write({ domain: 'rooms', savedAt: 1500, data: [] });
  expect(await cache.readAll()).toEqual([{ domain: 'rooms', savedAt: 2000, data: [{ id: 'one', name: 'Room' }] }]);
  expect(await cache.getUsage()).toBeGreaterThan(0);
  await cache.updateVerifiedAt(3000, 'admin');
  expect(cache.identity).toMatchObject({ verifiedAt: 3000, role: 'admin' });
  await cache.pruneBefore(2500);
  expect(await cache.readAll()).toEqual([]);
  cache.revoke();
  await expect(cache.readAll()).rejects.toThrow('locked');
  await cache.close();
  expect(mockClosed).toBe(true);
});

test('persists snapshots on disk across a separate process and a cache reopen', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'homenavi-cache-test-'));
  mockDatabasePath = join(directory, 'cache.db');
  let cache;
  try {
    cache = await openOfflineDatabase(marker, identity);
    await cache.write({ domain: 'rooms', savedAt: 2000, data: [{ id: 'one', name: 'Room' }] });
    await cache.close();
    cache = undefined;

    expect(readFileSync(mockDatabasePath).subarray(0, 16).toString()).toBe('SQLite format 3\0');
    const child = spawnSync(process.execPath, ['-e',
      "const db = new (require('node:sqlite').DatabaseSync)(process.argv[1]); console.log(db.prepare('SELECT payload FROM cache_snapshot WHERE domain = ?').get('rooms').payload); db.close();",
      mockDatabasePath], { encoding: 'utf8' });
    expect(child.status).toBe(0);
    expect(JSON.parse(child.stdout)).toEqual([{ id: 'one', name: 'Room' }]);

    cache = await openOfflineDatabase(marker);
    expect(cache.identity).toEqual(identity);
    expect(await cache.readAll()).toEqual([{ domain: 'rooms', savedAt: 2000, data: [{ id: 'one', name: 'Room' }] }]);
    await cache.close();
    cache = undefined;
    await expect(openOfflineDatabase({ ...marker, userId: 'other' })).rejects.toThrow('another account or server');
  } finally {
    await cache?.close();
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      const path = `${mockDatabasePath}${suffix}`;
      if (existsSync(path)) unlinkSync(path);
    }
    rmdirSync(directory);
  }
});

test('rejects invalid names and oversized writes without replacing a good snapshot', async () => {
  await expect(openOfflineDatabase({ ...marker, databaseName: '../other.db' }, identity)).rejects.toThrow('name is invalid');
  const cache = await openOfflineDatabase(marker, identity);
  await cache.write({ domain: 'tags', savedAt: 1000, data: [{ id: 'safe' }] });
  await expect(cache.write({ domain: 'tags', savedAt: 2000, data: 'x'.repeat(2 * 1024 * 1024) })).rejects.toThrow('storage limit');
  expect(await cache.readAll()).toEqual([{ domain: 'tags', savedAt: 1000, data: [{ id: 'safe' }] }]);
  await cache.close();
});

test('allows closing the connection again after a close failure', async () => {
  const cache = await openOfflineDatabase(marker, identity);
  mockCloseFailures = 1;
  await expect(cache.close()).rejects.toThrow('Close failed');
  await cache.close();
  expect(mockClosed).toBe(true);
});

test('idempotently clears an already-missing database while preserving real deletion errors', async () => {
  mockDeleteError = Object.assign(new Error('Database /path/cache.db not found'), { code: 'E_SQLITE_DELETE_DATABASE' });
  await deleteOfflineDatabase(marker.databaseName);
  expect(mockDeleteCalls).toBe(2);
  expect(mockClosed).toBe(true);
  mockDeleteError = Object.assign(new Error('Database not found'), { code: 'ERR_DATABASE_NOT_FOUND' });
  await deleteOfflineDatabase(marker.databaseName);
  expect(mockDeleteCalls).toBe(4);
  mockDeleteError = Object.assign(new Error('Unable to delete database that is currently open'), { code: 'E_SQLITE_DELETE_DATABASE' });
  await expect(deleteOfflineDatabase(marker.databaseName)).rejects.toThrow('currently open');
});

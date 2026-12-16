import { describe, expect, it } from 'vitest';
import { applyDeviceRealtimeMessage, COMMAND_RESULT_PREFIX, EVENT_PREFIX, METADATA_PREFIX, STATE_PREFIX } from './deviceEvents';

describe('shared HDP event handling', () => {
  it('merges metadata and state, ignores stale state, and removes devices', () => {
    const records = new Map();
    const id = 'mock/device';
    applyDeviceRealtimeMessage(records, `${METADATA_PREFIX}${id}`, JSON.stringify({ device_id: id, manufacturer: 'Mock' }));
    applyDeviceRealtimeMessage(records, `${STATE_PREFIX}${id}`, JSON.stringify({ device_id: id, state: { on: true }, ts: 200 }));
    expect(records.get(id)._last_state).toEqual({ on: true });
    expect(applyDeviceRealtimeMessage(records, `${STATE_PREFIX}${id}`, JSON.stringify({ state: { on: false }, ts: 100 }))).toBeNull();
    expect(records.get(id)._last_state).toEqual({ on: true });
    expect(applyDeviceRealtimeMessage(records, `${EVENT_PREFIX}${id}`, JSON.stringify({ event: 'device_removed' }))).toMatchObject({ kind: 'removed', changed: true });
    expect(records.has(id)).toBe(false);
  });

  it('preserves the authoritative command result over a duplicate adapter event', () => {
    const records = new Map();
    const topic = `${COMMAND_RESULT_PREFIX}mock/device`;
    applyDeviceRealtimeMessage(records, topic, JSON.stringify({ corr: 'one', origin: 'device-hub', status: 'failed', success: false }));
    const result = applyDeviceRealtimeMessage(records, topic, JSON.stringify({ corr: 'one', origin: 'adapter', status: 'queued' }));
    expect(result.result).toMatchObject({ status: 'failed', success: false });
    expect(applyDeviceRealtimeMessage(records, topic, 'invalid')).toBeNull();
  });
});

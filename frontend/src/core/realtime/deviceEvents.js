import { isCanonicalZigbeeId, mergeMetadataRecord, mergeStateRecord, normalizeDeviceId, safeParseJSON } from '../deviceHubModel';

export const HDP_ROOT = 'homenavi/hdp/';
export const METADATA_PREFIX = `${HDP_ROOT}device/metadata/`;
export const STATE_PREFIX = `${HDP_ROOT}device/state/`;
export const EVENT_PREFIX = `${HDP_ROOT}device/event/`;
export const COMMAND_RESULT_PREFIX = `${HDP_ROOT}device/command_result/`;
export const DEVICE_EVENT_FILTERS = [METADATA_PREFIX, STATE_PREFIX, EVENT_PREFIX, COMMAND_RESULT_PREFIX].map((prefix) => `${prefix}#`);

export function applyDeviceRealtimeMessage(records, topic, payload) {
  const prefix = [METADATA_PREFIX, STATE_PREFIX, EVENT_PREFIX, COMMAND_RESULT_PREFIX].find((item) => topic.startsWith(item));
  if (!prefix) return null;
  const data = safeParseJSON(payload);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const norm = normalizeDeviceId(data.device_id || data.deviceId || topic.slice(prefix.length));
  const id = norm.hdpId || '';
  if (!id || (id.startsWith('zigbee/') && !isCanonicalZigbeeId(id))) return null;
  const previous = records.get(id) || {};
  if (prefix === EVENT_PREFIX) {
    if (data.event !== 'device_removed') return null;
    return { kind: 'removed', id, changed: records.delete(id) };
  }
  if (prefix === STATE_PREFIX) {
    const merged = mergeStateRecord(previous, id, data);
    if (!merged) return null;
    records.set(id, merged);
    return { kind: 'state', id, changed: true };
  }
  if (prefix === METADATA_PREFIX) {
    records.set(id, mergeMetadataRecord(previous, data, id, norm.protocol));
    return { kind: 'metadata', id, changed: true };
  }
  const result = {
    corr: data.corr || data.correlation_id || '',
    success: typeof data.success === 'boolean' ? data.success : true,
    status: data.status || '',
    error: data.error || null,
    origin: data.origin || '',
    terminal: data.terminal === true,
    ts: data.ts || Date.now(),
  };
  const prior = previous.__lastCommandResult;
  const keepPrior = prior && prior.origin === 'device-hub' && result.origin !== 'device-hub' && prior.corr && prior.corr === result.corr;
  records.set(id, { ...previous, id, mapKey: id, device_id: id, externalId: id, hdpId: id, __lastCommandResult: keepPrior ? prior : result });
  return { kind: 'command', id, changed: true, result: keepPrior ? prior : result };
}

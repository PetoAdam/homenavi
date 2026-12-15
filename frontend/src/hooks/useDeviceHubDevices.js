import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { getSharedMqttConnection } from '../services/realtime/sharedMqtt';
import { clearStaleResourceCache, readStaleResourceCache, writeStaleResourceCache } from '../utils/staleResourceCache';
import { apiPaths } from '../core/api/apiPaths';
import { createDeviceHubConnectionInitialState, deviceHubConnectionReducer } from './deviceHubConnectionReducer';
import {
  isCanonicalZigbeeId,
  safeParseJSON,
  normalizeDescription,
  normalizeDeviceId,
  computeStats,
  normalizeDeviceConfiguration,
  normalizeTimestampMs,
  resolveRestStateUpdatedAt,
  mergeMetadataRecord,
  mergeStateRecord,
  hydrateDeviceHubRecords,
  publishDeviceHubDevices,
} from '../core/deviceHubModel';

export { normalizeDeviceConfiguration, normalizeTimestampMs, resolveRestStateUpdatedAt, mergeMetadataRecord, mergeStateRecord };

const HDP_SCHEMA = 'hdp.v1';
const HDP_ROOT = 'homenavi/hdp/';
const METADATA_PREFIX = `${HDP_ROOT}device/metadata/`;
const STATE_PREFIX = `${HDP_ROOT}device/state/`;
const EVENT_PREFIX = `${HDP_ROOT}device/event/`;
const PAIRING_PREFIX = `${HDP_ROOT}pairing/progress/`;
const COMMAND_PREFIX = `${HDP_ROOT}device/command/`;
const COMMAND_RESULT_PREFIX = `${HDP_ROOT}device/command_result/`;
const REALTIME_PATH = '/ws/hdp';
const REALTIME_SUBSCRIPTION_FILTERS = [
  METADATA_PREFIX + '#',
  STATE_PREFIX + '#',
  EVENT_PREFIX + '#',
  PAIRING_PREFIX + '#',
  COMMAND_RESULT_PREFIX + '#',
];
const DEVICE_LIST_CONNECT_REFRESH_FRESHNESS_MS = 3000;
const DEVICE_LIST_CACHE_TTL_MS = 20 * 1000;
const COOKIE_SESSION = 'cookie-session';

const textDecoder = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;

function normalizePairingAddedDevices(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map(item => {
      if (!item || typeof item !== 'object') return null;
      const addedAt = item.added_at || item.addedAt;
      const normalizedAddedAt = addedAt ? new Date(addedAt) : null;
      const updatedAt = item.updated_at || item.updatedAt;
      const normalizedUpdatedAt = updatedAt ? new Date(updatedAt) : null;
      return {
        deviceId: item.device_id || item.deviceId || '',
        protocol: item.protocol || '',
        externalId: item.external_id || item.externalId || '',
        name: item.name || '',
        state: item.state || '',
        type: item.type || '',
        manufacturer: item.manufacturer || '',
        model: item.model || '',
        description: normalizeDescription(item.description),
        icon: item.icon || '',
        addedAt: normalizedAddedAt && !Number.isNaN(normalizedAddedAt.getTime()) ? normalizedAddedAt : null,
        updatedAt: normalizedUpdatedAt && !Number.isNaN(normalizedUpdatedAt.getTime()) ? normalizedUpdatedAt : null,
      };
    })
    .filter(item => item && (item.deviceId || item.externalId));
}

function pairingAddedDeviceStateRank(value) {
  switch (`${value || ''}`.trim().toLowerCase()) {
    case 'detected':
      return 10;
    case 'finalizing':
      return 20;
    case 'completed':
      return 30;
    case 'failed':
      return 40;
    default:
      return 0;
  }
}

function pairingAddedDeviceMatches(left, right) {
  if (!left || !right) return false;
  const leftDeviceId = `${left.deviceId || ''}`.trim().toLowerCase();
  const rightDeviceId = `${right.deviceId || ''}`.trim().toLowerCase();
  if (leftDeviceId && rightDeviceId && leftDeviceId === rightDeviceId) {
    return true;
  }
  const leftExternalId = `${left.externalId || ''}`.trim().toLowerCase();
  const rightExternalId = `${right.externalId || ''}`.trim().toLowerCase();
  return Boolean(leftExternalId && rightExternalId && leftExternalId === rightExternalId);
}

function mergePairingAddedDevice(existing, incoming) {
  const addedAtCandidates = [existing?.addedAt, incoming?.addedAt]
    .filter(value => value instanceof Date && !Number.isNaN(value.getTime()));
  const updatedAtCandidates = [existing?.updatedAt, incoming?.updatedAt]
    .filter(value => value instanceof Date && !Number.isNaN(value.getTime()));
  const existingStateRank = pairingAddedDeviceStateRank(existing?.state);
  const incomingStateRank = pairingAddedDeviceStateRank(incoming?.state);
  return {
    ...existing,
    ...incoming,
    deviceId: incoming?.deviceId || existing?.deviceId || '',
    protocol: incoming?.protocol || existing?.protocol || '',
    externalId: incoming?.externalId || existing?.externalId || '',
    name: incoming?.name || existing?.name || '',
    state: incomingStateRank >= existingStateRank ? (incoming?.state || existing?.state || '') : (existing?.state || incoming?.state || ''),
    type: incoming?.type || existing?.type || '',
    manufacturer: incoming?.manufacturer || existing?.manufacturer || '',
    model: incoming?.model || existing?.model || '',
    description: incoming?.description || existing?.description || '',
    icon: incoming?.icon || existing?.icon || '',
    addedAt: addedAtCandidates.length > 0
      ? new Date(Math.min(...addedAtCandidates.map(value => value.getTime())))
      : null,
    updatedAt: updatedAtCandidates.length > 0
      ? new Date(Math.max(...updatedAtCandidates.map(value => value.getTime())))
      : null,
  };
}

export function mergePairingAddedDevices(existingValue, incomingValue) {
  const existing = normalizePairingAddedDevices(existingValue);
  const incoming = normalizePairingAddedDevices(incomingValue);
  if (existing.length === 0) return incoming;
  if (incoming.length === 0) return existing;

  const merged = [...existing];
  incoming.forEach(item => {
    const index = merged.findIndex(candidate => pairingAddedDeviceMatches(candidate, item));
    if (index >= 0) {
      merged[index] = mergePairingAddedDevice(merged[index], item);
      return;
    }
    merged.push(item);
  });
  return merged;
}

export function shouldSkipFreshDeviceListFetch(lastSuccessfulLoadAt, now = Date.now(), freshnessMs = DEVICE_LIST_CONNECT_REFRESH_FRESHNESS_MS) {
  if (!Number.isFinite(lastSuccessfulLoadAt) || lastSuccessfulLoadAt <= 0) {
    return false;
  }
  return (now - lastSuccessfulLoadAt) < freshnessMs;
}

function mapPairingSession(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const protocol = typeof raw.protocol === 'string' ? raw.protocol.toLowerCase() : '';
  if (!protocol) return null;
  const normalizeDate = value => {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const stage = canonicalizePairingProgressValue(raw.stage || '');
  return {
    id: raw.id || `${protocol}-${raw.started_at || Date.now()}`,
    protocol,
    status: normalizePairingRuntimeStatus(raw.status, stage),
    active: Boolean(raw.active),
    stage,
    mode: raw.mode || '',
    flowId: raw.flow_id || raw.flowId || '',
    message: raw.message || '',
    errorCode: raw.error_code || raw.errorCode || '',
    requiredInputs: Array.isArray(raw.required_inputs) ? raw.required_inputs : [],
    inputs: raw.inputs && typeof raw.inputs === 'object' ? { ...raw.inputs } : {},
    startedAt: normalizeDate(raw.started_at),
    expiresAt: normalizeDate(raw.expires_at),
    deviceId: raw.device_id || raw.deviceId || '',
    allowMultipleDevices: Boolean(raw.allow_multiple_devices || raw.allowMultipleDevices),
    addedDevices: normalizePairingAddedDevices(raw.added_devices || raw.addedDevices),
    metadata: raw.metadata && typeof raw.metadata === 'object' ? { ...raw.metadata } : {},
    progress: raw,
  };
}

function isTerminalPairingStatus(status) {
  return ['completed', 'failed', 'timeout', 'stopped', 'error'].includes(`${status || ''}`.toLowerCase());
}

const PAIRING_PROGRESS_ALIASES = {
  device_announce: 'device_detected',
  device_announced: 'device_detected',
  interview_started: 'interviewing',
  interview_succeeded: 'interview_complete',
};

const PAIRING_PROGRESS_RANK = {
  starting: 10,
  active: 20,
  in_progress: 20,
  device_joined: 30,
  device_detected: 30,
  interviewing: 40,
  interview_complete: 50,
  needs_input: 60,
  completed: 100,
  failed: 100,
  timeout: 100,
  stopped: 100,
  error: 100,
};

function canonicalizePairingProgressValue(value) {
  const normalized = `${value || ''}`.trim().toLowerCase();
  if (!normalized) return '';
  return PAIRING_PROGRESS_ALIASES[normalized] || normalized;
}

function pairingProgressRank(stage, status) {
  const normalizedStage = canonicalizePairingProgressValue(stage);
  const normalizedStatus = canonicalizePairingProgressValue(status);
  return Math.max(
    PAIRING_PROGRESS_RANK[normalizedStage] || 0,
    PAIRING_PROGRESS_RANK[normalizedStatus] || 0,
  );
}

function normalizePairingRuntimeStatus(status, stage) {
  const normalizedStatus = canonicalizePairingProgressValue(status);
  const normalizedStage = canonicalizePairingProgressValue(stage);

  if (isTerminalPairingStatus(normalizedStage)) {
    return normalizedStage;
  }
  if (isTerminalPairingStatus(normalizedStatus)) {
    return normalizedStatus;
  }
  if (normalizedStage === 'interview_complete' || normalizedStage === 'interviewing' || normalizedStage === 'device_detected' || normalizedStage === 'device_joined') {
    return normalizedStage;
  }
  return normalizedStatus || normalizedStage || 'in_progress';
}

export function buildPairingProgressSession(data, protocol, existing = null) {
  const normalizedProtocol = `${protocol || ''}`.trim().toLowerCase();
  if (!normalizedProtocol) return null;
  const explicitId = typeof data?.id === 'string' ? data.id : '';
  const stage = canonicalizePairingProgressValue(data?.stage || '');
  const status = normalizePairingRuntimeStatus(data?.status, stage);
  const isTerminal = isTerminalPairingStatus(status) || isTerminalPairingStatus(stage);
  const metadata = data?.metadata && typeof data.metadata === 'object' ? { ...data.metadata } : null;
  const existingStage = canonicalizePairingProgressValue(existing?.stage || '');
  const existingStatus = normalizePairingRuntimeStatus(existing?.status, existingStage);
  const shouldPreserveProgress = Boolean(existing?.active)
    && !isTerminal
    && pairingProgressRank(stage, status) > 0
    && pairingProgressRank(stage, status) < pairingProgressRank(existingStage, existingStatus);

  const finalStage = shouldPreserveProgress ? existingStage || stage : stage;
  const finalStatus = shouldPreserveProgress ? existingStatus || status : status;
  const finalIsTerminal = isTerminalPairingStatus(finalStatus) || isTerminalPairingStatus(finalStage);

  return {
    id: explicitId || existing?.id || normalizedProtocol,
    protocol: normalizedProtocol,
    status: finalStatus,
    active: typeof data?.active === 'boolean' ? (shouldPreserveProgress ? existing?.active : data.active) : !finalIsTerminal,
    allowMultipleDevices: Boolean(data?.allow_multiple_devices || data?.allowMultipleDevices || existing?.allowMultipleDevices),
    addedDevices: mergePairingAddedDevices(existing?.addedDevices || [], data?.added_devices || data?.addedDevices),
    metadata: metadata || existing?.metadata || {},
    stage: finalStage,
    mode: data?.mode || existing?.mode || '',
    flowId: data?.flow_id || data?.flowId || existing?.flowId || '',
    message: data?.message || '',
    errorCode: data?.error_code || data?.errorCode || '',
    requiredInputs: Array.isArray(data?.required_inputs) ? data.required_inputs : (existing?.requiredInputs || []),
    deviceId: data?.device_id || data?.deviceId || existing?.deviceId || '',
    progress: data,
  };
}

export function sessionsArrayToMap(payload, existing = {}) {
  if (!Array.isArray(payload)) return {};
  const next = {};
  payload.forEach(item => {
    const mapped = mapPairingSession(item);
    const session = mapped
      ? buildPairingProgressSession(item, mapped.protocol, existing?.[mapped.protocol])
      : null;
    if (session) {
      next[session.protocol] = session;
    }
  });
  return next;
}

export function pairingConfigArrayToMap(payload) {
  if (!Array.isArray(payload)) return {};
  const next = {};
  payload.forEach(item => {
    if (item && typeof item.protocol === 'string') {
      const key = item.protocol.toLowerCase();
      next[key] = item;
    }
  });
  return next;
}

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export function buildDeviceHubFetchOptions(accessToken = '') {
  const token = typeof accessToken === 'string' ? accessToken.trim() : '';
  if (!token || token === COOKIE_SESSION) {
    return { credentials: 'include' };
  }
  return {
    credentials: 'include',
    headers: { Authorization: `Bearer ${token}` },
  };
}

export default function useDeviceHubDevices(options = {}) {
  const {
    enabled = true,
    metadataMode: rawMetadataMode = 'rest',
    accessToken = '',
    authReady = false,
  } = options;
  const metadataMode = rawMetadataMode === 'ws' ? 'ws' : 'rest';
  const [devices, setDevices] = useState([]);
  const [stats, setStats] = useState({ total: 0, online: 0, withState: 0, sensors: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [connectionState, dispatchConnection] = useReducer(
    deviceHubConnectionReducer,
    metadataMode,
    createDeviceHubConnectionInitialState,
  );
  const [pairingSessions, setPairingSessions] = useState({});
  const [pairingConfig, setPairingConfig] = useState({});
  const deviceListCacheKey = accessToken ? `homenavi:device-hub:list:${accessToken.slice(-16)}` : 'homenavi:device-hub:list:anon';

  const devicesRef = useRef(new Map());
  const mqttConnRef = useRef(null);
  const updateScheduledRef = useRef(false);
  const mountedRef = useRef(false);
  const enabledRef = useRef(enabled);
  const realtimeInitStartedAtRef = useRef(0);
  const subscriptionAcksRef = useRef(new Set());
  const deviceLoadPromiseRef = useRef(null);
  const lastSuccessfulDeviceLoadAtRef = useRef(0);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    dispatchConnection({ type: 'reset', metadataMode });
  }, [metadataMode]);

  const resetRealtimeInitMetrics = useCallback(() => {
    realtimeInitStartedAtRef.current = nowMs();
    subscriptionAcksRef.current = new Set();
    dispatchConnection({ type: 'reset', metadataMode });
  }, [metadataMode]);

  const markRealtimeMetric = useCallback((key) => {
    const startedAt = realtimeInitStartedAtRef.current;
    if (!startedAt) return;
    const elapsed = Math.max(0, Math.round(nowMs() - startedAt));
    dispatchConnection({ type: 'mark-realtime-metric', key, elapsed });
  }, []);

  useEffect(() => {
    if (!enabled || !authReady) return;
    if (connectionState.realtimeMetrics.authReadyMs != null) return;
    markRealtimeMetric('authReadyMs');
  }, [authReady, connectionState.realtimeMetrics.authReadyMs, enabled, markRealtimeMetric]);

  const schedulePublish = useCallback(() => {
    if (updateScheduledRef.current || !enabledRef.current) return;
    updateScheduledRef.current = true;
    const publish = () => {
      updateScheduledRef.current = false;
      if (!mountedRef.current || !enabledRef.current) {
        return;
      }
      const nextDevices = publishDeviceHubDevices(devicesRef.current.entries());
      setDevices(nextDevices);
      setStats(computeStats(nextDevices));
      setLoading(false);
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(publish);
    } else {
      setTimeout(publish, 16);
    }
  }, []);

  const buildFetchOptions = useCallback(() => buildDeviceHubFetchOptions(accessToken), [accessToken]);

  const refreshPairings = useCallback(async () => {
    try {
      const response = await fetch('/api/hdp/pairings', buildFetchOptions());
      if (!response.ok) {
        throw new Error(`pairing request failed with status ${response.status}`);
      }
      const payload = await response.json();
      if (!mountedRef.current) {
        return;
      }
      setPairingSessions(prev => sessionsArrayToMap(payload, prev));
    } catch (err) {
      console.warn('Pairing status fetch failed', err);
    }
  }, [buildFetchOptions]);

  const refreshPairingConfig = useCallback(async () => {
    try {
      const response = await fetch('/api/hdp/pairing-config', buildFetchOptions());
      if (!response.ok) {
        throw new Error(`pairing config request failed with status ${response.status}`);
      }
      const payload = await response.json();
      if (!mountedRef.current) {
        return;
      }
      if (Array.isArray(payload)) {
        setPairingConfig(pairingConfigArrayToMap(payload));
      }
    } catch (err) {
      console.warn('Pairing config fetch failed', err);
    }
  }, [buildFetchOptions]);

  useEffect(() => {
    if (!enabledRef.current) {
      return;
    }
    refreshPairings();
    refreshPairingConfig();
  }, [enabled, refreshPairings, refreshPairingConfig]);

  const hydrateDeviceList = useCallback((payload, { markFresh = false } = {}) => {
    if (!Array.isArray(payload)) {
      return false;
    }
    const next = hydrateDeviceHubRecords(payload, devicesRef.current);
    if (!mountedRef.current || !enabledRef.current) {
      return false;
    }
    devicesRef.current = next;
    if (markFresh) {
      lastSuccessfulDeviceLoadAtRef.current = Date.now();
    }
    schedulePublish();
    return true;
  }, [schedulePublish]);

  const loadInitialDevices = useCallback(async ({ silent = false, minFreshMs = 0 } = {}) => {
    if (minFreshMs > 0 && shouldSkipFreshDeviceListFetch(lastSuccessfulDeviceLoadAtRef.current, Date.now(), minFreshMs)) {
      return true;
    }
    if (deviceLoadPromiseRef.current) {
      return deviceLoadPromiseRef.current;
    }
    const request = (async () => {
    try {
      const response = await fetch(apiPaths.hdpDevices, buildFetchOptions());
      if (!response.ok) {
        throw new Error(`request failed with status ${response.status}`);
      }
      const payload = await response.json();
      if (!Array.isArray(payload)) {
        throw new Error('invalid device list payload');
      }
      if (!hydrateDeviceList(payload, { markFresh: true })) {
        return false;
      }
      if (metadataMode === 'rest') {
        dispatchConnection({ type: 'set-metadata-status', value: { connected: true, source: 'rest' } });
      }
      writeStaleResourceCache(deviceListCacheKey, payload);
      setError(prev => {
        if (!prev) return prev;
        if (prev.includes('device list') || prev.includes('device stream')) return null;
        return prev;
      });
      schedulePublish();
      return true;
    } catch (err) {
      console.warn('Device list fetch failed', err);
      if (!mountedRef.current || !enabledRef.current) {
        return false;
      }
      if (!silent && metadataMode === 'rest') {
        dispatchConnection({ type: 'set-metadata-status', value: { connected: false, source: 'rest' } });
        setError(prev => prev || 'Unable to load device list');
        setLoading(false);
      }
      return false;
    } finally {
      if (deviceLoadPromiseRef.current === request) {
        deviceLoadPromiseRef.current = null;
      }
    }
    })();
    deviceLoadPromiseRef.current = request;
    return request;
  }, [buildFetchOptions, deviceListCacheKey, hydrateDeviceList, metadataMode, schedulePublish]);

  const handleRealtimeMessage = useCallback(({ topic, payloadString, payloadBytes }) => {
    if (!enabledRef.current || !topic) return;

    const payload = typeof payloadString === 'string' && payloadString
      ? payloadString
      : (textDecoder && payloadBytes ? textDecoder.decode(payloadBytes) : '');

    if (topic.startsWith(PAIRING_PREFIX)) {
      const data = safeParseJSON(payload) || {};
      const origin = typeof data.origin === 'string' ? data.origin.toLowerCase() : '';
      if (origin && origin !== 'device-hub') {
        return;
      }
      if (!origin) {
        return;
      }
      const protocol = (data.protocol || topic.slice(PAIRING_PREFIX.length) || '').toLowerCase();
      if (!protocol) return;
      setPairingSessions(prev => {
        const existing = prev?.[protocol];
        const session = buildPairingProgressSession(data, protocol, existing);
        if (!session) {
          return prev;
        }
        const explicitSessionId = typeof data.id === 'string' ? data.id : '';
        if (existing?.active && !session.active && explicitSessionId && existing.id && explicitSessionId !== existing.id) {
          return prev;
        }
        return { ...prev, [protocol]: session };
      });
      return;
    }

    if (topic.startsWith(METADATA_PREFIX)) {
      const data = safeParseJSON(payload);
      if (!data || typeof data !== 'object') return;
      const norm = normalizeDeviceId(data.device_id || data.deviceId || topic.slice(METADATA_PREFIX.length));
      const mapKey = norm.hdpId || '';
      if (!mapKey) return;

      if (String(mapKey).startsWith('zigbee/') && !isCanonicalZigbeeId(mapKey)) {
        return;
      }

      const prev = devicesRef.current.get(mapKey) || {};
      const merged = mergeMetadataRecord(prev, data, mapKey, norm.protocol);
      devicesRef.current.set(mapKey, merged);
      schedulePublish();
      return;
    }

    if (topic.startsWith(EVENT_PREFIX)) {
      const data = safeParseJSON(payload);
      if (!data || typeof data !== 'object') return;
      const norm = normalizeDeviceId(data.device_id || data.deviceId || topic.slice(EVENT_PREFIX.length));
      const mapKey = norm.hdpId || '';
      if (!mapKey) return;
      if (data.event === 'device_removed') {
        const removed = devicesRef.current.delete(mapKey);
        if (removed) {
          schedulePublish();
        }
      }
      return;
    }

    if (topic.startsWith(COMMAND_RESULT_PREFIX)) {
      const data = safeParseJSON(payload) || {};
      const norm = normalizeDeviceId(data.device_id || data.deviceId || topic.slice(COMMAND_RESULT_PREFIX.length));
      const mapKey = norm.hdpId || '';
      if (!mapKey) return;
      const result = {
        corr: data.corr || data.correlation_id || '',
        success: typeof data.success === 'boolean' ? data.success : true,
        status: data.status || '',
        error: data.error || null,
        origin: data.origin || '',
        terminal: data.terminal === true,
        ts: data.ts || Date.now(),
      };
      const prev = devicesRef.current.get(mapKey) || {};
      const prevResult = prev.__lastCommandResult || null;
      const shouldKeepPrev = prevResult
        && prevResult.origin === 'device-hub'
        && result.origin !== 'device-hub'
        && prevResult.corr
        && prevResult.corr === result.corr;
      devicesRef.current.set(mapKey, {
        ...prev,
        id: mapKey,
        mapKey,
        device_id: mapKey,
        externalId: mapKey,
        hdpId: mapKey,
        __lastCommandResult: shouldKeepPrev ? prevResult : result,
      });
      schedulePublish();
      return;
    }

    if (topic.startsWith(STATE_PREFIX)) {
      markRealtimeMetric('firstStateReceivedMs');
      dispatchConnection({ type: 'set-first-state-received', value: true });
      const stateEnvelope = safeParseJSON(payload) || {};
      const norm = normalizeDeviceId(stateEnvelope.device_id || topic.slice(STATE_PREFIX.length));
      const mapKey = norm.hdpId || '';
      if (!mapKey) return;

      if (String(mapKey).startsWith('zigbee/') && !isCanonicalZigbeeId(mapKey)) {
        return;
      }

      const prev = devicesRef.current.get(mapKey) || {};
      const merged = mergeStateRecord(prev, mapKey, stateEnvelope);
      if (!merged) return;
      devicesRef.current.set(mapKey, merged);
      schedulePublish();
    }
  }, [markRealtimeMetric, schedulePublish]);

  useEffect(() => {
    devicesRef.current = new Map();

    updateScheduledRef.current = false;

    if (!enabled) {
      mqttConnRef.current = null;
      deviceLoadPromiseRef.current = null;
      lastSuccessfulDeviceLoadAtRef.current = 0;
      clearStaleResourceCache(deviceListCacheKey);
      setDevices([]);
      setStats({ total: 0, online: 0, withState: 0, sensors: 0 });
      dispatchConnection({ type: 'reset', metadataMode });
      setLoading(false);
      setError(null);
      return undefined;
    }

    resetRealtimeInitMetrics();
    if (authReady) {
      markRealtimeMetric('authReadyMs');
    }
    setDevices([]);
    setStats({ total: 0, online: 0, withState: 0, sensors: 0 });
    dispatchConnection({ type: 'reset', metadataMode });
    setError(null);
    setLoading(true);

    const cachedDevices = readStaleResourceCache(deviceListCacheKey, DEVICE_LIST_CACHE_TTL_MS);
    if (hydrateDeviceList(cachedDevices)) {
      setLoading(false);
    }

    loadInitialDevices();

    const conn = getSharedMqttConnection({ path: REALTIME_PATH, clientIdPrefix: 'rt' });
    mqttConnRef.current = conn;

    const unsubStatus = conn.onStatus(({ connected, status }) => {
      if (!mountedRef.current || !enabledRef.current) return;
      if (connected) {
        markRealtimeMetric('socketOpenMs');
      } else {
        subscriptionAcksRef.current = new Set();
      }
      dispatchConnection({
        type: 'set-state-status',
        value: prev => ({
          ...prev,
          connected: Boolean(connected),
          subscribed: connected ? prev.subscribed : false,
        }),
      });
      if (metadataMode === 'ws') {
        dispatchConnection({ type: 'set-metadata-status', value: { connected: Boolean(connected), source: 'ws' } });
        setLoading(false);
      }
      if (!connected && (status === 'error' || status === 'disconnected')) {
        setError(prev => prev || 'Unable to connect to device stream');
      }
      if (connected) {
        setError(prev => (prev && prev.includes('device stream') ? null : prev));
        void loadInitialDevices({ silent: true, minFreshMs: DEVICE_LIST_CONNECT_REFRESH_FRESHNESS_MS });
      }
    });

    const unsubs = REALTIME_SUBSCRIPTION_FILTERS.map((filter) => conn.subscribe(filter, handleRealtimeMessage, {
      onSubscribed: ({ filter: subscribedFilter }) => {
        subscriptionAcksRef.current.add(subscribedFilter);
        const subscribed = subscriptionAcksRef.current.size >= REALTIME_SUBSCRIPTION_FILTERS.length;
        if (subscribed) {
          markRealtimeMetric('subscribeCompleteMs');
        }
        dispatchConnection({ type: 'set-state-status', value: prev => ({ ...prev, subscribed }) });
      },
    }));

    return () => {
      unsubs.forEach(fn => {
        try {
          fn();
        } catch {
          // ignore
        }
      });
      unsubStatus();
      mqttConnRef.current = null;
    };
  }, [authReady, deviceListCacheKey, enabled, handleRealtimeMessage, hydrateDeviceList, loadInitialDevices, markRealtimeMetric, metadataMode, resetRealtimeInitMetrics]);

  const sendDeviceCommand = useCallback((deviceId, statePatch) => new Promise((resolve, reject) => {
    const conn = mqttConnRef.current;
    if (!conn || typeof conn.isConnected !== 'function' || !conn.isConnected()) {
      reject(new Error('Not connected to device command channel'));
      return;
    }
    if (!deviceId || !statePatch || typeof statePatch !== 'object') {
      reject(new Error('Invalid command payload'));
      return;
    }
    const resolveTargetId = () => {
      const direct = devicesRef.current.get(deviceId);
      if (direct) {
        return direct.hdpId || direct.externalId || deviceId;
      }
      for (const [, dev] of devicesRef.current.entries()) {
        if (dev.id === deviceId || dev.mapKey === deviceId || dev.externalId === deviceId) {
          return dev.hdpId || dev.externalId || dev.id || deviceId;
        }
      }
      return deviceId;
    };
    const targetId = resolveTargetId();
    try {
      const corr = `cmd-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const envelope = {
        schema: HDP_SCHEMA,
        type: 'command',
        device_id: targetId,
        command: 'set_state',
        args: statePatch,
        ts: Date.now(),
        corr,
      };
      conn.publish(`${COMMAND_PREFIX}${targetId}`, JSON.stringify(envelope), { qos: 0, retained: false });
      resolve();
    } catch (err) {
      reject(err);
    }
  }), []);

  const renameDevice = useCallback(() => Promise.reject(new Error('Rename over MQTT is disabled; use HTTP fallback')), []);

  const commandLockReason = useMemo(() => {
    if (!authReady) return 'Waiting for authentication to finish.';
    if (!connectionState.stateStatus.connected) return 'Connecting live device channel…';
    if (!connectionState.stateStatus.subscribed) return 'Waiting for live topic subscriptions…';
    return '';
  }, [authReady, connectionState.stateStatus.connected, connectionState.stateStatus.subscribed]);

  const commandsReady = Boolean(authReady && connectionState.stateStatus.connected && connectionState.stateStatus.subscribed);

  const connectionInfo = useMemo(() => ({
    metadata: connectionState.metadataStatus,
    state: connectionState.stateStatus,
    timings: connectionState.realtimeMetrics,
    commandsReady,
    commandLockReason,
  }), [commandLockReason, commandsReady, connectionState.metadataStatus, connectionState.realtimeMetrics, connectionState.stateStatus]);

  const refreshDevices = useCallback(async () => {
    const refreshed = await loadInitialDevices({ minFreshMs: 0 });
    if (!refreshed) {
      throw new Error('Unable to refresh Device Hub inventory');
    }
  }, [loadInitialDevices]);

  return {
    devices,
    stats,
    loading,
    error,
    connectionInfo,
    sendDeviceCommand,
    renameDevice,
    pairingSessions,
    pairingConfig,
    refreshDevices,
    refreshPairings,
  };
}

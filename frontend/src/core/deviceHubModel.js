// Platform-neutral Device Hub normalization shared by the web app and mobile app.

const CANONICAL_ZIGBEE_ID_RE = /^zigbee\/0x[0-9a-f]{16}$/i;

export function isCanonicalZigbeeId(hdpId) {
  return CANONICAL_ZIGBEE_ID_RE.test(String(hdpId || '').trim());
}

export function safeParseJSON(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      return JSON.parse(trimmed);
    } catch (err) {
      console.warn('Failed to parse JSON payload', trimmed.slice(0, 120), err);
      return null;
    }
  }
  if (typeof value === 'object') {
    return value;
  }
  return null;
}

export function ensureArray(value) {
  if (Array.isArray(value)) {
    return value.map(item => (item && typeof item === 'object' ? { ...item } : item)).filter(Boolean);
  }
  if (value && typeof value === 'object') {
    return [{ ...value }];
  }
  if (typeof value === 'string') {
    const parsed = safeParseJSON(value);
    if (Array.isArray(parsed)) {
      return parsed;
    }
    if (parsed && typeof parsed === 'object') {
      return [parsed];
    }
  }
  return [];
}

export function normalizeManagementActions(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map(item => {
      if (!item || typeof item !== 'object') return null;
      const id = `${item.id || ''}`.trim();
      const command = `${item.command || ''}`.trim().toLowerCase();
      const mode = `${item.mode || ''}`.trim().toLowerCase();
      const label = `${item.label || ''}`.trim();
      if (!id || !command || !label) return null;
      return {
        id,
        command,
        mode,
        label,
        description: normalizeDescription(item.description),
      };
    })
    .filter(Boolean);
}

export function normalizeDeviceConfiguration(value, capabilitiesValue = [], inputsValue = [], protocolValue = '') {
  const capabilities = ensureArray(capabilitiesValue);
  const inputs = ensureArray(inputsValue);
  const protocol = `${protocolValue || ''}`.trim().toLowerCase();
  const fallbackReady = capabilities.length > 0 || inputs.length > 0;
  const fallback = fallbackReady
    ? { ready: true, status: 'configured', message: '' }
    : {
        ready: false,
        status: 'incomplete',
        message: protocol === 'zigbee'
          ? 'Device metadata is incomplete. Refresh or reinterview the device to load capabilities and controls.'
          : 'Device metadata is incomplete. The adapter has not reported capabilities or controls yet.',
      };

  if (!value || typeof value !== 'object') {
    return fallback;
  }

  const ready = typeof value.ready === 'boolean' ? value.ready : fallback.ready;
  const status = `${value.status || (ready ? 'configured' : 'incomplete')}`.trim().toLowerCase() || (ready ? 'configured' : 'incomplete');
  const message = normalizeDescription(value.message) || (ready ? '' : fallback.message);
  return { ready, status, message };
}

export function normalizeDescription(value) {
  if (typeof value === 'string') {
    return value.replace(/\s+/g, ' ').trim();
  }
  if (value && typeof value === 'object' && 'text' in value) {
    return normalizeDescription(value.text);
  }
  return '';
}

export function normalizeTimestampMs(value) {
  if (value instanceof Date) {
    const timestamp = value.getTime();
    return Number.isNaN(timestamp) ? null : timestamp;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric) && numeric > 0) {
      return numeric;
    }
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

export function resolveRestStateUpdatedAt(raw, prev = null) {
  const explicit = normalizeTimestampMs(
    raw?.state_updated_at
    ?? raw?.stateUpdatedAt
    ?? raw?.state_updated
    ?? raw?.stateUpdated,
  );
  if (explicit) return explicit;
  const previous = normalizeTimestampMs(prev?.stateUpdatedAt);
  return previous || null;
}

export function ensureStateObject(value) {
  if (!value) return {};
  if (typeof value === 'string') {
    const parsed = safeParseJSON(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  }
  if (typeof value === 'object') {
    return { ...value };
  }
  return {};
}

export function normalizeDeviceId(raw) {
  const deviceId = (raw || '').trim();
  if (!deviceId) {
    return { external: '', hdpId: '', protocol: '', adapter: '' };
  }
  const parts = deviceId.split('/').filter(Boolean);
  if (parts.length === 0) {
    return { external: deviceId, hdpId: deviceId, protocol: '', adapter: '' };
  }
  const protocol = parts[0];
  if (parts.length === 1) {
    return { external: deviceId, hdpId: deviceId, protocol, adapter: '' };
  }

  const rest = parts.slice(1).join('/');
  return { external: rest, hdpId: `${protocol}/${rest}`, protocol, adapter: '' };
}

export function toBoolean(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['on', 'true', '1', 'yes', 'enabled'].includes(normalized)) return true;
    if (['off', 'false', '0', 'no', 'disabled'].includes(normalized)) return false;
  }
  return false;
}

export function shouldIncludeDevice(raw) {
  if (!raw || typeof raw !== 'object') return false;
  if (raw.__hasMetadata) return true;
  if (raw.metadataUpdatedAt) return true;
  if (raw.manufacturer || raw.model || raw.description || raw.protocol) return true;
  if (ensureArray(raw.capabilities).length > 0) return true;
  if (ensureArray(raw.inputs).length > 0) return true;
  return Object.keys(ensureStateObject(raw._last_state)).length > 0;
}

export function transformEntry(key, raw) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const stateObj = ensureStateObject(raw._last_state);
  const capabilities = ensureArray(raw.capabilities);
  const inputs = ensureArray(raw.inputs);
  const lastSeen = raw.last_seen ? new Date(raw.last_seen) : null;
  const metadataUpdatedAt = raw.metadataUpdatedAt ? new Date(raw.metadataUpdatedAt) : null;
  const stateUpdatedAt = raw.stateUpdatedAt ? new Date(raw.stateUpdatedAt) : null;
  const createdAt = raw.created_at ? new Date(raw.created_at) : null;
  const updatedAt = raw.updated_at ? new Date(raw.updated_at) : null;
  const lastCommandResult = raw.__lastCommandResult || null;
  const lastStateCorr = typeof raw.__lastStateCorr === 'string' ? raw.__lastStateCorr : '';
  const hasToggle = capabilities.some(cap => {
    const id = (cap.id || cap.property || '').toLowerCase();
    const valueType = (cap.value_type || cap.valueType || '').toLowerCase();
    const kind = (cap.kind || '').toLowerCase();
    return id === 'state' || id === 'on' || valueType === 'boolean' || kind === 'binary';
  });
  const toggleState = (() => {
    if ('state' in stateObj) return toBoolean(stateObj.state);
    if ('on' in stateObj) return toBoolean(stateObj.on);
    return null;
  })();
  const externalId = raw.device_id || raw.deviceId || raw.external_id || raw.externalId || raw.externalID || raw.external || key;
  const hdpId = raw.hdpId || raw.device_id || raw.deviceId || externalId || key;
  const icon = typeof raw.icon === 'string' ? raw.icon : (raw.metadata?.icon || '');
  const configuration = normalizeDeviceConfiguration(raw.configuration, capabilities, inputs, raw.protocol || '');
  return {
    key,
    mapKey: key,
    externalId,
    hdpId,
    id: hdpId,
    protocol: raw.protocol || '',
    type: raw.type || '',
    manufacturer: raw.manufacturer || '',
    model: raw.model || '',
    firmware: raw.firmware || raw.software_build_id || '',
    description: normalizeDescription(raw.description),
    icon,
    capabilities,
    inputs,
    configuration,
    managementActions: normalizeManagementActions(raw.management_actions || raw.managementActions),
    online: Boolean(raw.online),
    lastSeen,
    createdAt,
    updatedAt,
    metadataUpdatedAt,
    state: stateObj,
    stateUpdatedAt,
    stateHasValues: Object.keys(stateObj).length > 0,
    hasToggle,
    toggleState,
    lastCommandResult,
    lastStateCorr,
  };
}

export function mergeMetadataRecord(prev, data, mapKey, protocolHint = '') {
  const online = typeof data?.online === 'boolean' ? data.online : prev?.online;
  const lastSeen = data?.last_seen ?? data?.lastSeen ?? prev?.last_seen;
  const pendingState = ensureStateObject(prev?.__pendingState);
  const pendingStateTs = Number(prev?.__pendingStateTs || 0);
  const pendingStateCorr = typeof prev?.__pendingStateCorr === 'string' ? prev.__pendingStateCorr : '';
  const mergedState = Object.keys(pendingState).length > 0
    ? pendingState
    : ensureStateObject(prev?._last_state);

  const merged = {
    ...(prev || {}),
    id: mapKey,
    mapKey,
    device_id: mapKey,
    externalId: mapKey,
    hdpId: mapKey,
    protocol: data?.protocol || prev?.protocol || protocolHint || (mapKey.includes('/') ? mapKey.split('/')[0] : ''),
    manufacturer: data?.manufacturer ?? prev?.manufacturer,
    model: data?.model ?? prev?.model,
    firmware: data?.firmware ?? prev?.firmware,
    description: normalizeDescription(data?.description ?? prev?.description),
    icon: data?.icon ?? prev?.icon,
    capabilities: ensureArray(data?.capabilities ?? prev?.capabilities),
    inputs: ensureArray(data?.inputs ?? prev?.inputs),
    configuration: normalizeDeviceConfiguration(
      data?.configuration ?? prev?.configuration,
      data?.capabilities ?? prev?.capabilities,
      data?.inputs ?? prev?.inputs,
      data?.protocol ?? prev?.protocol ?? protocolHint,
    ),
    managementActions: normalizeManagementActions(data?.management_actions ?? data?.managementActions ?? prev?.managementActions),
    online: typeof online === 'boolean' ? online : Boolean(prev?.online),
    last_seen: lastSeen,
    _last_state: mergedState,
    stateUpdatedAt: pendingStateTs || prev?.stateUpdatedAt || null,
    metadataUpdatedAt: Date.now(),
    __hasMetadata: true,
  };
  if (pendingStateCorr) {
    merged.__lastStateCorr = pendingStateCorr;
  }
  delete merged.__pendingState;
  delete merged.__pendingStateTs;
  delete merged.__pendingStateCorr;
  return merged;
}

export function mergeStateRecord(prev, mapKey, stateEnvelope) {
  const stateObj = ensureStateObject(stateEnvelope?.state || stateEnvelope?.data || stateEnvelope);
  if (!Object.keys(stateObj).length) return null;

  const incomingCorr = typeof stateEnvelope?.corr === 'string' ? stateEnvelope.corr.trim() : '';
  const incomingTs = Number(stateEnvelope?.ts || stateEnvelope?.timestamp || Date.now());
  const previous = prev || {};

  if (mapKey.startsWith('zigbee/') && !previous.__hasMetadata) {
    const prevPendingTs = Number(previous.__pendingStateTs || 0);
    if (prevPendingTs && incomingTs && incomingTs < prevPendingTs) {
      return null;
    }
    return {
      ...previous,
      id: mapKey,
      mapKey,
      device_id: mapKey,
      externalId: mapKey,
      hdpId: mapKey,
      __pendingState: stateObj,
      __pendingStateTs: incomingTs || Date.now(),
      __pendingStateCorr: incomingCorr,
      last_seen: incomingTs || Date.now(),
      online: true,
    };
  }

  const prevTs = previous.stateUpdatedAt instanceof Date
    ? previous.stateUpdatedAt.getTime()
    : typeof previous.stateUpdatedAt === 'number'
      ? previous.stateUpdatedAt
      : 0;
  if (prevTs && incomingTs && incomingTs < prevTs) {
    return null;
  }
  const merged = {
    ...previous,
    id: mapKey,
    mapKey,
    device_id: mapKey,
    externalId: mapKey,
    hdpId: mapKey,
    _last_state: stateObj,
    last_seen: incomingTs || Date.now(),
    stateUpdatedAt: incomingTs || Date.now(),
    online: true,
    __lastStateCorr: incomingCorr,
  };
  if (previous.__hasMetadata) {
    merged.__hasMetadata = true;
  }
  return merged;
}

export function computeStats(devices) {
  const total = devices.length;
  if (total === 0) {
    return { total: 0, online: 0, withState: 0, sensors: 0 };
  }
  let online = 0;
  let withState = 0;
  let sensors = 0;
  devices.forEach(dev => {
    if (dev.online) online += 1;
    if (dev.stateHasValues) withState += 1;
    if (dev.capabilities.some(cap => (cap.kind || '').toLowerCase() === 'numeric')) sensors += 1;
  });
  return { total, online, withState, sensors };
}

// Converts the REST device list into the same raw records used by realtime metadata/state updates.
export function hydrateDeviceHubRecords(payload, previousEntries = new Map(), now = Date.now()) {
  if (!Array.isArray(payload)) return null;
  const next = new Map();
  payload.forEach(item => {
    if (!item || typeof item !== 'object') return;
    const idFromApi = item.device_id || item.external_id || item.id;
    const norm = normalizeDeviceId(idFromApi);
    const mapKey = norm.hdpId || idFromApi;
    if (!mapKey) return;
    if (String(mapKey).startsWith('zigbee/') && !isCanonicalZigbeeId(mapKey)) return;

    const stateObj = ensureStateObject(item.state);
    const prev = previousEntries.get(mapKey) || {};
    const stateUpdatedAt = Object.keys(stateObj).length > 0
      ? resolveRestStateUpdatedAt(item, prev)
      : (prev.stateUpdatedAt ?? null);
    next.set(mapKey, {
      ...prev,
      ...item,
      id: mapKey,
      mapKey,
      device_id: mapKey,
      externalId: mapKey,
      hdpId: mapKey,
      icon: typeof item.icon === 'string' ? item.icon : (item.metadata?.icon || ''),
      capabilities: ensureArray(item.capabilities),
      inputs: ensureArray(item.inputs),
      configuration: normalizeDeviceConfiguration(item.configuration, item.capabilities, item.inputs, item.protocol),
      description: normalizeDescription(item.description),
      _last_state: Object.keys(stateObj).length > 0 ? stateObj : ensureStateObject(prev._last_state),
      metadataUpdatedAt: now,
      stateUpdatedAt,
      __hasMetadata: true,
    });
  });
  return next;
}

// Produces sorted, UI-ready devices from raw Device Hub records.
export function publishDeviceHubDevices(entries) {
  const nextDevices = [];
  Array.from(entries || []).forEach(([id, raw]) => {
    if (String(id || '').startsWith('zigbee/') && !isCanonicalZigbeeId(id)) return;
    if (!shouldIncludeDevice(raw)) return;
    const entry = transformEntry(id, raw);
    if (entry) nextDevices.push(entry);
  });
  return nextDevices.sort((a, b) => {
    const aKey = String(a?.hdpId || a?.externalId || a?.id || '').toLowerCase();
    const bKey = String(b?.hdpId || b?.externalId || b?.id || '').toLowerCase();
    return aKey.localeCompare(bKey, undefined, { sensitivity: 'base' });
  });
}

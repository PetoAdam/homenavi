export function normalizeHistoryPoints(points) {
  const source = Array.isArray(points) ? points : [];
  return source.map((point) => {
    let payload = point?.payload;
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload); } catch { payload = {}; }
    }
    return {
      ts: point?.ts,
      payload: payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {},
      retained: Boolean(point?.retained),
      topic: point?.topic || '',
    };
  });
}

export function unitForHistoryMetric(device, key) {
  const name = String(key || '').toLowerCase();
  const fallback = { temperature: '°C', humidity: '%', battery: '%', voltage: 'mV', linkquality: 'lqi' };
  const capabilities = Array.isArray(device?.capabilities) ? device.capabilities : [];
  const capability = capabilities.find(cap => String(cap?.id || cap?.property || cap?.name || '').toLowerCase() === name);
  return capability?.unit || capability?.units || fallback[name] || '';
}

function parseBooleanish(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  if (['true', 'on', '1', 'yes', 'enabled', 'active', 'detected', 'present', 'open'].includes(v)) return true;
  if (['false', 'off', '0', 'no', 'disabled', 'inactive', 'clear', 'absent', 'closed'].includes(v)) return false;
  return null;
}

function parseNumberish(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return null;
  const number = Number(value.trim());
  return Number.isFinite(number) ? number : null;
}

export function extractMetricSeries(points) {
  const metrics = new Map();
  const reserved = new Set(['schema', 'device_id', 'deviceid', 'external_id', 'externalid', 'protocol', 'topic', 'retained', 'ts', 'timestamp', 'time', 'received_at', 'receivedat']);
  const binary = new Set(['state', 'on', 'power', 'contact', 'open', 'closed', 'occupancy', 'motion', 'presence', 'water_leak', 'leak', 'moisture', 'smoke', 'tamper', 'battery_low', 'low_battery']);
  (Array.isArray(points) ? points : []).forEach((point) => {
    const payload = point?.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !point.ts) return;
    const state = payload.state && typeof payload.state === 'object' && !Array.isArray(payload.state) ? payload.state : payload;
    Object.entries(state).forEach(([key, raw]) => {
      if (!key || reserved.has(key.toLowerCase())) return;
      const number = parseNumberish(raw);
      let kind = null, value = null;
      if (number !== null) {
        kind = binary.has(key.toLowerCase()) && (number === 0 || number === 1) ? 'boolean' : 'number';
        value = kind === 'boolean' ? number === 1 : number;
      } else {
        value = parseBooleanish(raw);
        if (value !== null) kind = 'boolean';
      }
      if (!kind) return;
      const metric = metrics.get(key) || { key, kind, series: [] };
      if (metric.kind !== kind) metric.kind = metric.kind === 'boolean' || kind === 'boolean' ? 'boolean' : 'number';
      metric.series.push({ ts: point.ts, value });
      metrics.set(key, metric);
    });
  });
  return Array.from(metrics.values()).sort((a, b) => a.key.localeCompare(b.key, undefined, { sensitivity: 'base' }));
}

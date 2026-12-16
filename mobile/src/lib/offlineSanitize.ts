import type { CacheDomain } from './offlineCacheTypes';
import { parseDashboardDocShape } from '@/shared/core';

type JsonRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is JsonRecord => !!value && typeof value === 'object' && !Array.isArray(value);
const string = (value: unknown) => {
  if (typeof value !== 'string') return '';
  if (value.length > 512) throw new Error('A server value exceeds the offline storage limit.');
  return value;
};
const requiredId = (value: unknown) => {
  const id = string(value).trim();
  if (!id) throw new Error('Server data is missing an identifier.');
  return id;
};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const plainObject = (value: unknown): JsonRecord => {
  if (typeof value === 'string') {
    try { return plainObject(JSON.parse(value)); } catch { throw new Error('Server data contains invalid JSON.'); }
  }
  if (!isRecord(value)) throw new Error('Server data has an invalid shape.');
  return value;
};
const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const coordinate = (value: unknown): number | null => {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const jsonList = (value: unknown): unknown[] => {
  if (value == null) return [];
  if (typeof value === 'string') {
    try { return jsonList(JSON.parse(value)); } catch { throw new Error('Server list contains invalid JSON.'); }
  }
  if (!Array.isArray(value)) throw new Error('Server list has an invalid shape.');
  return value;
};
const strings = (value: unknown) => jsonList(value).map((entry) => {
  if (typeof entry !== 'string') throw new Error('Server list contains an invalid value.');
  return string(entry);
});
const metadataList = (value: unknown): unknown[] => {
  if (typeof value === 'string') {
    try { return metadataList(JSON.parse(value)); } catch { throw new Error('Device metadata contains invalid JSON.'); }
  }
  return isRecord(value) ? [value] : jsonList(value);
};
const pick = (value: JsonRecord, keys: string[]) => Object.fromEntries(keys.filter((key) => typeof value[key] === 'string' || typeof value[key] === 'boolean' || finite(value[key]) || value[key] === null).map((key) => [key, typeof value[key] === 'string' ? string(value[key]) : value[key]]));
const stateKeys = new Set(['on', 'state', 'brightness', 'color_temp', 'power', 'energy', 'temperature', 'humidity', 'battery', 'illuminance', 'voltage', 'current', 'occupancy', 'contact', 'motion', 'co2', 'pressure', 'volume', 'linkquality']);
const safeStates = new Set(['on', 'off', 'true', 'false', '1', '0', 'yes', 'no', 'enabled', 'disabled', 'open', 'closed', 'locked', 'unlocked', 'idle', 'active', 'heat', 'cool', 'auto', 'unknown']);
const numericStates = new Set(['brightness', 'color_temp', 'power', 'energy', 'temperature', 'humidity', 'battery', 'illuminance', 'voltage', 'current', 'co2', 'pressure', 'volume', 'linkquality']);
const widgetTypes = new Set(['homenavi.weather', 'homenavi.device', 'homenavi.device.multi', 'homenavi.device.graph', 'homenavi.group.controls', 'homenavi.map', 'homenavi.automation.manual_trigger']);
const widgetSettingKeys = ['title', 'city', 'location', 'location_name', 'lat', 'lon', 'unit', 'device_id', 'ers_device_id', 'hdp_device_id', 'device_ids', 'group_id', 'group_ids', 'metric', 'metric_key', 'field', 'workflow_id', 'show_rooms', 'show_devices'];

function mapMeta(value: unknown) {
  const meta = isRecord(value) ? value : {};
  const map = isRecord(meta.map) ? meta.map : {};
  const result: JsonRecord = {};
  const x = coordinate(map.x), y = coordinate(map.y);
  if (x !== null && y !== null) { result.x = x; result.y = y; }
  if (Array.isArray(map.points)) {
    if (!map.points.every((point) => isRecord(point) && coordinate(point.x) !== null && coordinate(point.y) !== null)) throw new Error('Room geometry is invalid.');
    result.points = map.points.map((point) => ({ x: coordinate((point as JsonRecord).x), y: coordinate((point as JsonRecord).y) }));
  }
  const walls = map.wall_lengths ?? map.wallLengths;
  if (Array.isArray(walls)) result.wall_lengths = walls.map(coordinate);
  const favorites = map.favorite_fields ?? map.favoriteFields ?? map.favorite_keys ?? map.favoriteKeys;
  if (Array.isArray(favorites)) result.favorite_fields = strings(favorites);
  else {
    const single = map.favorite_field ?? map.favoriteField ?? map.favorite_key ?? map.favoriteKey;
    if (typeof single === 'string' && single.trim()) result.favorite_fields = [string(single).trim()];
  }
  if (typeof map.temperature_device_id === 'string') result.temperature_device_id = string(map.temperature_device_id);
  return { map: result, ...(typeof meta.temperature_device_id === 'string' ? { temperature_device_id: string(meta.temperature_device_id) } : {}) };
}

function tag(value: unknown) {
  const item = plainObject(value);
  return { id: requiredId(item.id), name: string(item.name), slug: string(item.slug) };
}

function ersDevice(value: unknown) {
  const item = plainObject(value);
  return { id: requiredId(item.id), name: string(item.name), description: string(item.description), room_id: string(item.room_id), meta: mapMeta(item.meta), tags: jsonList(item.tags).map(tag), hdp_external_ids: strings(item.hdp_external_ids) };
}

function device(value: unknown) {
  const item = plainObject(value);
  requiredId(item.device_id || item.id);
  const state = item.state == null ? {} : plainObject(item.state);
  const safeState = Object.fromEntries(Object.entries(state).filter(([key, val]) => stateKeys.has(key.toLowerCase()) && ((typeof val === 'number' && Number.isFinite(val)) || typeof val === 'boolean' || (typeof val === 'string' && val.length <= 64 && (safeStates.has(val.trim().toLowerCase()) || (numericStates.has(key.toLowerCase()) && val.trim() !== '' && Number.isFinite(Number(val))))))));
  const capabilities = metadataList(item.capabilities).map(plainObject).map((entry) => ({ ...pick(entry, ['id', 'property', 'name', 'kind', 'value_type', 'valueType', 'unit']), access: isRecord(entry.access) ? pick(entry.access, ['read', 'write', 'set']) : {}, range: isRecord(entry.range) ? pick(entry.range, ['min', 'max', 'step']) : {} }));
  const inputs = metadataList(item.inputs).map(plainObject).map((entry) => ({ ...pick(entry, ['id', 'type', 'label', 'property', 'capability_id']), range: isRecord(entry.range) ? pick(entry.range, ['min', 'max', 'step']) : {} }));
  return { ...pick(item, ['id', 'device_id', 'protocol', 'external_id', 'type', 'manufacturer', 'model', 'description', 'icon', 'online', 'last_seen', 'state_updated_at']), capabilities, inputs, state: safeState };
}

function room(value: unknown) {
  const item = plainObject(value);
  return { id: requiredId(item.id), slug: string(item.slug), name: string(item.name), meta: mapMeta(item.meta) };
}

function group(value: unknown) {
  const item = plainObject(value);
  return { id: requiredId(item.id), slug: string(item.slug), name: string(item.name), description: string(item.description), device_ids: strings(item.device_ids), hdp_external_ids: strings(item.hdp_external_ids), devices: jsonList(item.devices).map(ersDevice) };
}

function dashboard(value: unknown) {
  const input = plainObject(value);
  const doc = plainObject(input.doc);
  if (!Array.isArray(doc.items)) throw new Error('Dashboard items are invalid.');
  const items = doc.items.map(plainObject).filter((item) => widgetTypes.has(string(item.widget_type))).map((item) => {
    const settings = item.settings == null ? {} : plainObject(item.settings);
    const safeSettings = Object.fromEntries(widgetSettingKeys.filter((key) => {
      const field = settings[key];
      return typeof field === 'string' || typeof field === 'boolean' || finite(field) || (Array.isArray(field) && field.every((entry) => typeof entry === 'string'));
    }).map((key) => [key, typeof settings[key] === 'string' ? string(settings[key]) : Array.isArray(settings[key]) ? strings(settings[key]) : settings[key]]));
    return { instance_id: requiredId(item.instance_id), widget_type: string(item.widget_type), enabled: item.enabled !== false, settings: safeSettings };
  });
  const ids = new Set(items.map((item) => item.instance_id));
  const layouts: JsonRecord = parseDashboardDocShape(doc).layoutsByCols;
  const safeLayouts = Object.fromEntries(['1', '2', '3', '4'].map((mode) => [mode, list(layouts[mode]).filter(isRecord).filter((item) => ids.has(string(item.i))).map((item) => pick(item, ['i', 'x', 'y', 'w', 'h', 'minW', 'minH', 'mobile_height_explicit']))]));
  if (!finite(input.layout_version)) throw new Error('Dashboard version is invalid.');
  const omitted = doc.items.length - items.length;
  return { dashboard_id: requiredId(input.dashboard_id), layout_version: input.layout_version, offline_omitted_widgets: finite(input.offline_omitted_widgets) ? input.offline_omitted_widgets : omitted, doc: { items, layouts_by_cols: safeLayouts } };
}

function workflows(value: unknown) {
  const response = plainObject(value);
  if (!Array.isArray(response.workflows)) throw new Error('Automation list is invalid.');
  return { workflows: response.workflows.map((raw) => {
    const item = plainObject(raw);
    const definition = plainObject(item.definition);
    if (!Array.isArray(definition.nodes)) throw new Error('Automation definition is invalid.');
    const nodes = definition.nodes.map(plainObject).map((node) => {
      const kind = string(node.kind);
      const data = isRecord(node.data) ? node.data : {};
      const cron = kind === 'trigger.schedule' && typeof data.cron === 'string' && /^[\d*/,\-\sA-Za-z?]+$/.test(data.cron) ? string(data.cron) : '';
      return { kind, data: cron ? { cron } : {} };
    });
    return { id: requiredId(item.id), name: string(item.name), enabled: item.enabled === true, sort_order: finite(item.sort_order) ? item.sort_order : 0, definition: { nodes } };
  }) };
}

export function sanitizeOfflineDomain(domain: CacheDomain, value: unknown): unknown {
  if (domain === 'dashboard') return dashboard(value);
  if (domain === 'automations') return workflows(value);
  if (!Array.isArray(value)) throw new Error('Server list has an invalid shape.');
  switch (domain) {
  case 'devices': return value.map(device);
  case 'ersDevices': return value.map(ersDevice);
  case 'groups': return value.map(group);
  case 'rooms': return value.map(room);
  case 'tags': return value.map(tag);
  }
}

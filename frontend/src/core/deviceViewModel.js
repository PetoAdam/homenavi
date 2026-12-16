import { readDevicePlacementFromErsMeta, readFavoriteFieldsFromErsMeta } from '../components/Map/mapErsMeta';
import { isValidControlOverride, resolveControlComponent, resolveInputLabel, sanitizeInputKey, toControlBoolean } from '../components/common/DeviceControlRenderer/deviceControlUtils';
import { buildInitialControlValues, buildNormalizedInputs, buildPayloadForInput, findToggleInput, getStateValueForInput } from '../utils/groupControls';
import { resolveCommandDeviceId } from '../utils/deviceIdentity';
import { formatMetricValueAndUnitForKey } from '../utils/stateFormat';

// Platform-neutral device view model used by mobile cards and sheets.

const POWER_KEYS = new Set(['on', 'state', 'power']);

function stateObject(device) {
  return device?.state && typeof device.state === 'object' && !Array.isArray(device.state) ? device.state : {};
}

function capabilities(device) {
  return [
    ...(Array.isArray(device?.capabilities) ? device.capabilities : []),
    ...(Array.isArray(device?.state?.capabilities) ? device.state.capabilities : []),
  ];
}

function pickStateValue(state, key) {
  if (state[key] !== undefined) return state[key];
  const lower = String(key).toLowerCase();
  const match = Object.keys(state).find((candidate) => candidate.toLowerCase() === lower || candidate.toLowerCase().replace(/[^a-z0-9]/g, '') === lower.replace(/[^a-z0-9]/g, ''));
  return match ? state[match] : undefined;
}

function labelForKey(key) {
  return String(key || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

export function deviceAvailability(device) {
  if (device?.configuration && device.configuration.ready === false) return 'configuration-incomplete';
  if (device?.online === false) return 'unavailable';
  if (device?.online === true) return 'available';
  return 'unknown';
}

export function devicePower(device) {
  const toggle = findToggleInput(device);
  if (!toggle) return 'not-supported';
  let value = getStateValueForInput(device, toggle);
  if (value === undefined && typeof device?.toggleState === 'boolean') value = device.toggleState;
  if (value === undefined || value === null || value === '') return 'unknown';
  return toControlBoolean(value) ? 'on' : 'off';
}

export function deviceFavoriteFields(device, limit = 2) {
  const state = stateObject(device);
  const caps = capabilities(device);
  const configured = readFavoriteFieldsFromErsMeta(device);
  const keys = configured.filter((key, index, list) => list.findIndex((other) => other.toLowerCase() === key.toLowerCase()) === index);
  const fields = [];
  for (const key of keys) {
    const raw = pickStateValue(state, key);
    const { valueText, unit } = formatMetricValueAndUnitForKey(key, raw, caps);
    fields.push({ key, label: labelForKey(key), displayValue: valueText || '—', unit: unit || '' });
    if (fields.length >= limit) break;
  }
  return fields;
}

export function deviceControls(device) {
  const inputs = buildNormalizedInputs(device);
  const values = buildInitialControlValues(device, inputs);
  return inputs.map((input) => toMobileControl(input, values[sanitizeInputKey(input)]));
}

export function toMobileControl(input, value) {
  return {
    id: sanitizeInputKey(input),
    label: resolveInputLabel(input),
    kind: resolveControlComponent(input),
    presentationOverride: isValidControlOverride(input),
    value,
    min: Number.isFinite(input.range?.min) ? input.range.min : undefined,
    max: Number.isFinite(input.range?.max) ? input.range.max : undefined,
    step: Number.isFinite(input.range?.step) && input.range.step > 0 ? input.range.step : undefined,
    options: Array.isArray(input.options) ? input.options.map((option) => ({ value: String(option?.value ?? ''), label: String(option?.label ?? option?.value ?? '') })) : [],
    unit: input.capability?.unit || input.unit || '',
    isPower: POWER_KEYS.has(String(input.property || '').toLowerCase()),
    mixed: Boolean(input.mixed),
    annotation: input.annotation || '',
    raw: input,
  };
}

export function buildDeviceCommand(control, value) {
  return buildPayloadForInput(control?.raw || control, value);
}

export function buildPowerCommand(device, on) {
  const toggle = findToggleInput(device);
  return toggle ? buildPayloadForInput(toggle, on) : null;
}

export function toMobileDevice(device) {
  const availability = deviceAvailability(device);
  return {
    key: resolveCommandDeviceId(device) || String(device?.ersId || device?.id || ''),
    ersId: device?.ersId || '',
    hdpId: device?.hdpId || '',
    commandDeviceId: resolveCommandDeviceId(device),
    name: device?.displayName || device?.name || device?.hdpId || 'Device',
    roomId: device?.room_id || device?.room?.id || '',
    roomName: device?.roomName || device?.room?.name || '',
    tags: (Array.isArray(device?.tags) ? device.tags : []).map((tag) => (typeof tag === 'string' ? { id: tag, name: tag } : { id: tag?.id || tag?.slug || tag?.name, name: tag?.name || tag?.slug || '' })).filter((tag) => tag.name),
    protocol: device?.protocol || '',
    icon: device?.icon || '',
    type: device?.type || '',
    online: typeof device?.online === 'boolean' ? device.online : null,
    lastSeenAt: device?.lastSeen instanceof Date ? device.lastSeen.toISOString() : (device?.last_seen || ''),
    stateUpdatedAt: device?.stateUpdatedAt instanceof Date ? device.stateUpdatedAt.toISOString() : (device?.stateUpdatedAt || ''),
    availability,
    power: devicePower(device),
    mapPosition: readDevicePlacementFromErsMeta(device),
    favoriteFields: deviceFavoriteFields(device),
    raw: device,
  };
}

export function summarizeDevices(devices) {
  const mapped = (Array.isArray(devices) ? devices : []).map((device) => (device?.raw ? device : toMobileDevice(device)));
  return {
    total: mapped.length,
    on: mapped.filter((device) => device.availability === 'available' && device.power === 'on').length,
    unavailable: mapped.filter((device) => device.availability === 'unavailable').length,
  };
}

export function formatDeviceSummary(summary) {
  const parts = [`${summary.on} on`];
  if (summary.unavailable) parts.push(`${summary.unavailable} unavailable`);
  return parts.join(' · ');
}

export function deviceMatchesFilters(device, { search = '', room = 'All', protocol = 'All', tag = 'All', power = 'All' } = {}) {
  const query = search.trim().toLowerCase();
  const text = [device.name, device.roomName, device.protocol, ...device.tags.map((item) => item.name)].join(' ').toLowerCase();
  return (!query || text.includes(query))
    && (room === 'All' || device.roomName === room)
    && (protocol === 'All' || device.protocol.toLowerCase() === protocol.toLowerCase())
    && (tag === 'All' || device.tags.some((item) => item.name === tag))
    && (power === 'All' || (power === 'Unavailable' ? device.availability === 'unavailable' : device.power === power.toLowerCase()));
}

import { toControlBoolean } from '../components/common/DeviceControlRenderer/deviceControlUtils';

// Shared command lifecycle helpers. A queued request is not considered successful until state confirms it.

export const COMMAND_STATUS = {
  idle: 'idle',
  sending: 'sending',
  queued: 'queued',
  confirmed: 'confirmed',
  failed: 'failed',
  timedOut: 'timed-out',
};

function valuesMatch(expected, actual) {
  if (typeof expected === 'boolean') return actual !== undefined && toControlBoolean(actual) === expected;
  if (typeof expected === 'number') return Number(actual) === expected;
  if (typeof expected === 'string' && ['on', 'off'].includes(expected.toLowerCase())) return actual !== undefined && toControlBoolean(actual) === (expected.toLowerCase() === 'on');
  if (expected && typeof expected === 'object') return JSON.stringify(expected) === JSON.stringify(actual);
  return String(expected ?? '') === String(actual ?? '');
}

export function stateMatchesCommand(device, payload) {
  const expected = payload?.state;
  if (!expected || typeof expected !== 'object') return false;
  const state = device?.state && typeof device.state === 'object' ? device.state : {};
  return Object.entries(expected).every(([key, value]) => {
    if (key === 'transition_ms') return true;
    if (key === 'on' && state.on === undefined && state.state !== undefined) return valuesMatch(value, state.state);
    if (key === 'state' && state.state === undefined && state.on !== undefined) return valuesMatch(value, state.on);
    return valuesMatch(value, state[key]);
  });
}

export function commandStatusFromResponse(response) {
  if (!response?.success) return COMMAND_STATUS.failed;
  return String(response.data?.status || '').toLowerCase() === 'queued' ? COMMAND_STATUS.queued : COMMAND_STATUS.confirmed;
}

export function createCorrelationId(random = Math.random) {
  return `mobile-${Date.now().toString(36)}-${Math.floor(random() * 1e9).toString(36)}`;
}

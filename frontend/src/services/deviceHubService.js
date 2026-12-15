import http from './httpClient';
import { apiPaths } from '../core/api/apiPaths';

const DEVICE_HUB_BASE = '/api/hdp';
const DEFAULT_DEVICE_COMMAND_REQUEST_TIMEOUT_MS = 60000;

function parsePositiveTimeoutMs(value) {
  const parsed = Number.parseInt(String(value ?? '').trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function getRuntimeConfig() {
  if (typeof window === 'undefined') return {};
  return window.__HOMENAVI_RUNTIME_CONFIG__ || {};
}

function getDeviceCommandRequestTimeoutMs() {
  const runtimeConfig = getRuntimeConfig();
  return (
    parsePositiveTimeoutMs(runtimeConfig.deviceCommandRequestTimeoutMs)
    ?? parsePositiveTimeoutMs(runtimeConfig.deviceCommandTimeoutMs)
    ?? parsePositiveTimeoutMs(runtimeConfig.deviceControlRequestTimeoutMs)
    ?? parsePositiveTimeoutMs(import.meta.env?.VITE_DEVICE_COMMAND_REQUEST_TIMEOUT_MS)
    ?? parsePositiveTimeoutMs(import.meta.env?.VITE_DEVICE_COMMAND_TIMEOUT_MS)
    ?? parsePositiveTimeoutMs(import.meta.env?.VITE_DEVICE_CONTROL_REQUEST_TIMEOUT_MS)
    ?? DEFAULT_DEVICE_COMMAND_REQUEST_TIMEOUT_MS
  );
}

export async function updateDevice(deviceId, payload, token) {
  if (!deviceId) {
    return { success: false, error: 'Missing device id' };
  }
  if (!payload || typeof payload !== 'object') {
    return { success: false, error: 'Missing update payload' };
  }
  return await http.patch(`${DEVICE_HUB_BASE}/devices/${deviceId}`, payload, { token });
}

export async function setDeviceIcon(deviceId, icon, token) {
  const normalized = typeof icon === 'string' ? icon.trim() : '';
  const payload = normalized ? { icon: normalized } : { icon: '' };
  return updateDevice(deviceId, payload, token);
}

export async function sendDeviceCommand(deviceId, payload, token) {
  if (!deviceId) {
    return { success: false, error: 'Missing device id' };
  }
  if (!payload || typeof payload !== 'object') {
    return { success: false, error: 'Missing command payload' };
  }
  return await http.post(apiPaths.hdpDeviceCommand(deviceId), payload, {
    token,
    timeout: getDeviceCommandRequestTimeoutMs(),
  });
}

export async function refreshDevice(deviceId, options = {}, token) {
  if (!deviceId) {
    return { success: false, error: 'Missing device id' };
  }
  return await http.post(`${DEVICE_HUB_BASE}/devices/${deviceId}/refresh`, options, { token });
}

export async function reconfigureDevice(deviceId, payload = {}, token) {
  if (!deviceId) {
    return { success: false, error: 'Missing device id' };
  }
  if (!payload || typeof payload !== 'object') {
    return { success: false, error: 'Missing reconfigure payload' };
  }
  return await http.post(`${DEVICE_HUB_BASE}/devices/${deviceId}/reconfigure`, payload, { token });
}

export async function createDevice(payload, token) {
  return await http.post(`${DEVICE_HUB_BASE}/devices`, payload, { token });
}

export async function deleteDevice(deviceId, token, options = {}) {
  if (!deviceId) {
    return { success: false, error: 'Missing device id' };
  }
  const params = new URLSearchParams();
  if (options.force) {
    params.set('force', '1');
  }
  const query = params.toString();
  const suffix = query ? `?${query}` : '';
  return await http.del(`${DEVICE_HUB_BASE}/devices/${deviceId}${suffix}`, { token });
}

export async function listIntegrations(token) {
  return await http.get(`${DEVICE_HUB_BASE}/integrations`, { token });
}

export async function listDevices(token) {
  return await http.get(apiPaths.hdpDevices, { token });
}

export async function startPairing(payload, token) {
  if (!payload || typeof payload !== 'object') {
    return { success: false, error: 'Missing pairing payload' };
  }
  return await http.post(`${DEVICE_HUB_BASE}/pairings`, payload, { token });
}

export async function stopPairing(protocol, token) {
  const normalized = typeof protocol === 'string' ? protocol.trim().toLowerCase() : '';
  if (!normalized) {
    return { success: false, error: 'Protocol required' };
  }
  const params = new URLSearchParams({ protocol: normalized }).toString();
  return await http.del(`${DEVICE_HUB_BASE}/pairings?${params}`, { token });
}

export async function listPairings(token) {
  return await http.get(`${DEVICE_HUB_BASE}/pairings`, { token });
}

export async function listPairingConfig(token) {
  return await http.get(`${DEVICE_HUB_BASE}/pairing-config`, { token });
}

export default {
  updateDevice,
  setDeviceIcon,
  sendDeviceCommand,
  refreshDevice,
  reconfigureDevice,
  createDevice,
  deleteDevice,
  listDevices,
  listIntegrations,
  startPairing,
  stopPairing,
  listPairings,
  listPairingConfig,
};

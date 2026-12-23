import { buildWsConfig, SharedMqttConnection } from '../../core/realtime/mqttConnection';

const GLOBAL_KEY = '__homenaviSharedMqtt__';

function resolveGatewayUrl() {
  const override = import.meta.env.VITE_GATEWAY_ORIGIN;
  try {
    if (override) return new URL(override).toString();
  } catch (err) {
    console.warn('Invalid VITE_GATEWAY_ORIGIN, falling back to window.origin', err);
  }
  return window.location.origin;
}

export function getSharedMqttConnection({ path, clientIdPrefix } = {}) {
  if (globalThis.__HOMENAVI_DEMO__) return globalThis.__HOMENAVI_DEMO__.mqtt;
  const p = String(path || '').trim();
  if (!p) throw new Error('getSharedMqttConnection requires { path }');
  const baseUrl = resolveGatewayUrl();
  const cfg = buildWsConfig(p, baseUrl);
  const key = `${cfg.host}:${cfg.port}${cfg.path}|ssl=${cfg.useSSL}`;
  if (!globalThis[GLOBAL_KEY]) globalThis[GLOBAL_KEY] = new Map();
  const store = globalThis[GLOBAL_KEY];
  let entry = store.get(key);
  if (!entry) {
    entry = new SharedMqttConnection({ path: p, clientIdPrefix, baseUrl });
    let hiddenAt = document.visibilityState === 'hidden' ? Date.now() : null;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt !== null) {
        const hiddenFor = Date.now() - hiddenAt;
        hiddenAt = null;
        if (hiddenFor >= 5000 && entry._hasActiveListeners()) entry.reconnect('resume');
      }
    });
    window.addEventListener('online', () => {
      if (entry._hasActiveListeners() && !entry.isConnected()) entry.reconnect('online');
    });
    window.addEventListener('pageshow', (event) => {
      if (event.persisted && entry._hasActiveListeners()) entry.reconnect('pageshow');
    });
    store.set(key, entry);
  }
  return entry;
}

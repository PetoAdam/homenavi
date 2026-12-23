import axios from 'axios';

// Unified HTTP client with consistent error shaping & auth header injection.
// Usage: http.get(url, { token, params }); http.post(url, data, { token });

const instance = axios.create({
  // baseURL could be set if gateway path prefix is common; keep relative for proxy flexibility.
  timeout: 15000,
});

export function installDemoAdapter(adapter) {
  instance.defaults.adapter = adapter;
  axios.defaults.adapter = adapter;
}

// Access token in-memory cache (AuthContext should also update this)
let currentAccessToken = null;
const COOKIE_SESSION = 'cookie-session';
export function setAccessToken(token) { currentAccessToken = token; }

let refreshPromise = null;

export function refreshSession() {
  if (!refreshPromise) {
    const refresh = () => axios.post('/api/auth/refresh', {}, { timeout: 15000 });
    refreshPromise = (globalThis.navigator?.locks
      ? navigator.locks.request('homenavi-session-refresh', refresh)
      : refresh()).finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

instance.interceptors.request.use(cfg => {
  if (currentAccessToken && currentAccessToken !== COOKIE_SESSION && !cfg.headers['Authorization']) {
    cfg.headers['Authorization'] = `Bearer ${currentAccessToken}`;
  }
  return cfg;
});

instance.interceptors.response.use(r => r, async (error) => {
  const { response, config } = error || {};
  if (!response) return Promise.reject(error);
  // Only attempt refresh on 401 and once per request
  if (response.status === 401 && config && !config._retry && currentAccessToken === COOKIE_SESSION && !config.url?.startsWith('/api/auth/login') && config.url !== '/api/auth/refresh') {
    config._retry = true;
    try {
      await refreshSession();
      if (currentAccessToken === COOKIE_SESSION) {
        delete config.headers['Authorization'];
        return instance(config);
      }
      return Promise.reject(error);
    } catch (e) {
      if (e?.response?.status === 401) currentAccessToken = null;
      return Promise.reject(e);
    }
  }
  return Promise.reject(error);
});

// Standard error normalizer
function normalizeError(err, fallback) {
  const resp = err?.response;
  const data = resp?.data;
  return {
    success: false,
    status: resp?.status,
    error: data?.error || data?.message || err.message || fallback,
  data: data,
    raw: err,
  };
}

function authHeaders(token, contentType = 'application/json') {
  const h = {};
  if (token && token !== COOKIE_SESSION) h['Authorization'] = `Bearer ${token}`;
  if (contentType) h['Content-Type'] = contentType;
  return h;
}

// Core request helpers returning { success, ... }
async function get(url, { token, params, responseType, timeout } = {}) {
  try {
    const resp = await instance.get(url, { params, responseType, timeout, headers: authHeaders(token) });
    return { success: true, data: resp.data, status: resp.status };
  } catch (err) { return normalizeError(err, 'GET failed'); }
}

async function del(url, { token, data, timeout } = {}) {
  try {
    const resp = await instance.delete(url, { data, timeout, headers: authHeaders(token) });
    return { success: true, data: resp.data, status: resp.status };
  } catch (err) { return normalizeError(err, 'DELETE failed'); }
}

async function post(url, data, { token, contentType = 'application/json', params, timeout } = {}) {
  try {
    const resp = await instance.post(url, data, { params, timeout, headers: authHeaders(token, contentType) });
    return { success: true, data: resp.data, status: resp.status };
  } catch (err) { return normalizeError(err, 'POST failed'); }
}

async function put(url, data, { token, contentType = 'application/json', params, timeout } = {}) {
  try {
    const resp = await instance.put(url, data, { params, timeout, headers: authHeaders(token, contentType) });
    return { success: true, data: resp.data, status: resp.status };
  } catch (err) { return normalizeError(err, 'PUT failed'); }
}

async function patch(url, data, { token, contentType = 'application/json', timeout } = {}) {
  try {
    const resp = await instance.patch(url, data, { timeout, headers: authHeaders(token, contentType) });
    return { success: true, data: resp.data, status: resp.status };
  } catch (err) { return normalizeError(err, 'PATCH failed'); }
}

export const http = { get, post, put, patch, del, authHeaders, setAccessToken };
export default http;

import { apiPaths } from './apiPaths';

// Fetch-based HomeNavi client for runtimes without the web app's same-origin Axios setup.
// Native React Native fetch uses the platform cookie store, so HttpOnly session cookies stay out of JavaScript.

const DEFAULT_TIMEOUT_MS = 15000;

function joinUrl(baseUrl, path) {
  return `${String(baseUrl || '').replace(/\/+$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
}

function withQuery(path, params) {
  const entries = Object.entries(params || {}).filter(([, value]) => value !== undefined && value !== null && value !== '');
  if (!entries.length) return path;
  const search = entries.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`).join('&');
  return `${path}${path.includes('?') ? '&' : '?'}${search}`;
}

async function readBody(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function createHomenaviClient({ baseUrl, fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS, onUnauthorized } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('createHomenaviClient requires fetch');
  let refreshPromise = null;

  async function rawRequest(method, path, { body, params, timeout = timeoutMs, headers, verifyOrigin = false } = {}) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeout) : null;
    try {
      const response = await fetchImpl(joinUrl(baseUrl, withQuery(path, params)), {
        method,
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller?.signal,
      });
      if (verifyOrigin && response.url) {
        let matches = false;
        try { matches = new URL(response.url).origin === new URL(baseUrl).origin; } catch { matches = false; }
        if (!matches) return { success: false, status: 0, data: null, error: 'The server redirected to a different origin.' };
      }
      const data = await readBody(response);
      if (!response.ok) {
        return {
          success: false,
          status: response.status,
          data,
          error: (data && typeof data === 'object' && (data.error || data.message)) || `Request failed with status ${response.status}`,
        };
      }
      return { success: true, status: response.status, data };
    } catch (error) {
      const timedOut = error?.name === 'AbortError';
      return { success: false, status: 0, data: null, error: timedOut ? 'The server did not respond.' : (error?.message || 'Network request failed'), networkError: true, timedOut };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function refreshSession() {
    if (!refreshPromise) {
      refreshPromise = rawRequest('POST', apiPaths.authRefresh, { body: {} }).finally(() => { refreshPromise = null; });
    }
    return refreshPromise;
  }

  async function request(method, path, options = {}) {
    const result = await rawRequest(method, path, options);
    const isAuthPath = path.startsWith('/api/auth/login') || path === apiPaths.authRefresh || path.startsWith('/api/mobile/');
    if (!isAuthPath && path.startsWith('/api/') && result.status === 403) onUnauthorized?.(result);
    if (result.status !== 401 || isAuthPath || options.skipRefresh) return result;
    const refreshed = await refreshSession();
    if (!refreshed.success) {
      if (refreshed.status === 401 || refreshed.status === 403) {
        onUnauthorized?.(refreshed);
        return refreshed;
      }
      return refreshed;
    }
    const retried = await rawRequest(method, path, options);
    if (retried.status === 401 || retried.status === 403) onUnauthorized?.(retried);
    return retried;
  }

  return {
    baseUrl,
    request,
    get: (path, options) => request('GET', path, options),
    post: (path, body, options = {}) => request('POST', path, { ...options, body }),
    put: (path, body, options = {}) => request('PUT', path, { ...options, body }),
    patch: (path, body, options = {}) => request('PATCH', path, { ...options, body }),
    del: (path, options) => request('DELETE', path, options),
    refreshSession,

    getBootstrap: () => rawRequest('GET', apiPaths.mobileBootstrap, { timeout: 8000, verifyOrigin: true }),
    validateServer: () => rawRequest('GET', apiPaths.mobileValidate, { timeout: 8000, verifyOrigin: true }),
    loginStart: (email, password) => rawRequest('POST', apiPaths.authLoginStart, { body: { email, password } }),
    loginFinish: (userId, code, recoveryCode = false) => rawRequest('POST', apiPaths.authLoginFinish, { body: { user_id: userId, code, ...(recoveryCode ? { recovery_code: true } : {}) } }),
    requestPasswordReset: (email) => rawRequest('POST', apiPaths.authPasswordResetRequest, { body: { email } }),
    exchangeGoogleMobileCode: (payload) => rawRequest('POST', apiPaths.authGoogleMobileExchange, { body: payload }),
    logout: () => rawRequest('POST', apiPaths.authLogout, { body: {} }),
    getMe: () => request('GET', apiPaths.authMe),

    listDevices: () => request('GET', apiPaths.hdpDevices),
    sendDeviceCommand: (deviceId, payload) => request('POST', apiPaths.hdpDeviceCommand(deviceId), { body: payload, timeout: 60000 }),
    listErsDevices: () => request('GET', apiPaths.ersDevices),
    createErsDevice: (payload) => request('POST', apiPaths.ersDevices, { body: payload }),
    setErsDeviceBindings: (id, ids) => request('PUT', apiPaths.ersDeviceBindings(id), { body: { hdp_external_ids: ids } }),
    listErsGroups: () => request('GET', apiPaths.ersGroups),
    createErsGroup: (payload, key) => request('POST', apiPaths.ersGroups, { body: payload, headers: key ? { 'Idempotency-Key': key } : undefined }),
    listErsRooms: () => request('GET', apiPaths.ersRooms),
    createErsRoom: (payload) => request('POST', apiPaths.ersRooms, { body: payload }),
    patchErsRoom: (id, patch) => request('PATCH', apiPaths.ersRoom(id), { body: patch }),
    patchErsDevice: (id, patch) => request('PATCH', apiPaths.ersDevice(id), { body: patch }),
    listErsTags: () => request('GET', apiPaths.ersTags),
    getDashboard: () => request('GET', apiPaths.dashboardMe),
    updateDashboard: (layoutVersion, doc) => request('PUT', apiPaths.dashboardMe, { body: { layout_version: layoutVersion, doc } }),
    getWidgetCatalog: () => request('GET', apiPaths.widgetCatalog),
    getWeather: (params) => request('GET', apiPaths.weather, { params }),
    listStatePoints: (deviceId, params = {}) => request('GET', apiPaths.historyState, { params: { device_id: deviceId, ...params } }),
    listWorkflows: () => request('GET', apiPaths.automationWorkflows),
    createWorkflow: (payload) => request('POST', apiPaths.automationWorkflows, { body: payload }),
    getWorkflow: (id) => request('GET', apiPaths.automationWorkflow(id)),
    updateWorkflow: (id, definition) => request('PUT', apiPaths.automationWorkflow(id), { body: { definition } }),
    enableWorkflow: (id) => request('POST', apiPaths.automationWorkflowEnable(id), { body: {} }),
    disableWorkflow: (id) => request('POST', apiPaths.automationWorkflowDisable(id), { body: {} }),
    runWorkflow: (id, idempotencyKey) => request('POST', apiPaths.automationWorkflowRun(id), { body: {}, headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined }),
    listRuns: (id, limit = 5) => request('GET', apiPaths.automationWorkflowRuns(id), { params: { limit } }),
    getRun: (runId) => request('GET', apiPaths.automationRun(runId)),
    getIntegrationRegistry: () => request('GET', apiPaths.integrationsRegistry, { params: { ts: Date.now() } }),
  };
}

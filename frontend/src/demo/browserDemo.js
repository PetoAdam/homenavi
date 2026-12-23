import { createDemoClient } from './demoClient';
import { installDemoAdapter } from '../services/httpClient';

const SPOTIFY_WIDGET = 'demo.spotify.player';
const ok = (data, status = 200) => ({ success: true, status, data });
const missing = (path) => ({ success: false, status: 501, error: `Not available in the browser demo: ${path}`, data: { error: 'Not available in the browser demo.' } });
const spotify = { id: 'spotify', display_name: 'Spotify', icon: 'spotify', description: 'Simulated music playback and dashboard controls.', installed_version: 'demo', widgets: [{ id: SPOTIFY_WIDGET }], route: '/apps/spotify' };
const marketplace = [
  { id: 'spotify', name: 'Spotify', version: '1.0.9', description: 'Bring music controls to your dashboard.', publisher: 'HomeNavi', icon: 'spotify', verified: true, installed: true },
  { id: 'connector', name: 'Connector Blinds', version: '0.1.5', description: 'Control compatible smart blinds.', publisher: 'Homenavi Community', icon: 'sliders', verified: true },
  { id: 'lg-thinq', name: 'LG ThinQ', version: '0.3.11', description: 'Explore connected appliance controls.', publisher: 'Homenavi Community', icon: 'tv', verified: true },
  { id: 'emodul', name: 'eModul', version: '0.2.2', description: 'Manage heating and climate zones.', publisher: 'PetoAdam', icon: 'thermometer', verified: true },
  { id: 'integration-template', name: 'Integration Template', version: '0.7.8', description: 'A starter scaffold for building integrations.', publisher: 'HomeNavi', icon: 'code', verified: true },
];

export function createBrowserDemo() {
  const client = createDemoClient({ expanded: true });
  let dashboardReady;
  const mqttListeners = new Set();
  const socketListeners = new Map();
  let pairingSession = null;
  let pairingTimers = [];
  const stopPairingTimers = () => {
    pairingTimers.forEach(clearTimeout);
    pairingTimers = [];
  };
  const updatePairing = (status) => {
    if (!pairingSession) return;
    pairingSession = { ...pairingSession, status, stage: status, active: !['completed', 'stopped'].includes(status) };
    const topic = `homenavi/hdp/pairing/progress/${pairingSession.protocol}`;
    const payloadString = JSON.stringify({ ...pairingSession, origin: 'device-hub' });
    for (const entry of mqttListeners) {
      if (topic.startsWith(entry.filter.replace(/#$/, ''))) entry.handler({ topic, payloadString });
    }
  };
  const notifySocket = (path, data) => {
    for (const listener of socketListeners.get(path) || []) listener({ data: JSON.stringify(data) });
  };
  const notifyDevice = async (id, correlation) => {
    const result = await client.listDevices();
    const device = result.data?.find((item) => item.device_id === id);
    if (!device) return;
    const topic = `homenavi/hdp/device/state/${id}`;
    const payloadString = JSON.stringify({ device_id: id, state: device.state, ts: Date.now(), corr: correlation });
    for (const entry of mqttListeners) {
      if (topic.startsWith(entry.filter.replace(/#$/, ''))) entry.handler({ topic, payloadString });
    }
  };
  const sendCommand = async (id, payload) => {
    const result = await client.sendDeviceCommand(id, payload);
    if (result.success) setTimeout(() => { void notifyDevice(id, payload?.correlation_id); }, 500);
    return result;
  };
  const getDashboard = async () => {
    if (!dashboardReady) {
      dashboardReady = (async () => {
        const current = await client.getDashboard();
        if (!current.success) throw new Error(current.error || 'Could not initialize the demo dashboard.');
        const doc = current.data.doc;
        const quickControls = doc.items.find((item) => item.instance_id === 'quick-1');
        if (!quickControls) throw new Error('The demo dashboard is missing quick controls.');
        quickControls.settings.device_ids.push('ers-desk', 'ers-bedside-left');
        const livingRoomLights = doc.items.find((item) => item.instance_id === 'group-1');
        if (!livingRoomLights) throw new Error('The demo dashboard is missing living room lights.');
        livingRoomLights.settings.fields_layout = 'list';
        const extraItems = [
          { instance_id: 'spotify-demo', widget_type: SPOTIFY_WIDGET, enabled: true, settings: {} },
          { instance_id: 'thermostat', widget_type: 'homenavi.device', enabled: true, settings: { ers_device_id: 'ers-thermostat', title: 'Home climate', fields: ['temperature'], controls: ['on', 'target_temperature'] } },
          { instance_id: 'bedroom', widget_type: 'homenavi.group.controls', enabled: true, settings: { group_id: 'group-bedroom', title: 'Bedroom lights' } },
          { instance_id: 'office', widget_type: 'homenavi.device.multi', enabled: true, settings: { title: 'Office essentials', device_ids: ['ers-desk', 'ers-office-strip', 'ers-air-purifier'] } },
          { instance_id: 'dining', widget_type: 'homenavi.device', enabled: true, settings: { ers_device_id: 'ers-dining-light', title: 'Dining pendant', controls: ['on', 'brightness', 'color_temp'], fields_layout: 'list' } },
          { instance_id: 'away', widget_type: 'homenavi.automation.manual_trigger', enabled: true, settings: { workflow_id: 'wf-away', title: 'Away from home' } },
          { instance_id: 'energy', widget_type: 'homenavi.device', enabled: true, settings: { ers_device_id: 'ers-laundry', title: 'Laundry plug', fields: ['power', 'energy'], controls: ['on'] } },
        ];
        doc.items.push(...extraItems);
        for (const [columns, layout] of Object.entries(doc.layouts_by_cols)) {
          let y = Math.max(0, ...layout.map((item) => item.y + item.h));
          for (const item of extraItems) {
            layout.push({ i: item.instance_id, x: 0, y, w: Number(columns) >= 2 ? 2 : 1, h: 6 });
            y += 6;
          }
        }
        doc.layouts_by_cols['4'] = [
          { i: 'weather-1', x: 0, y: 0, w: 1, h: 5 },
          { i: 'quick-1', x: 1, y: 0, w: 1, h: 5 },
          { i: 'map-1', x: 2, y: 0, w: 2, h: 8 },
          { i: 'thermostat', x: 0, y: 5, w: 1, h: 5 },
          { i: 'group-1', x: 1, y: 5, w: 1, h: 5 },
          { i: 'spotify-demo', x: 2, y: 8, w: 1, h: 4 },
          { i: 'automation-1', x: 3, y: 8, w: 1, h: 3 },
          { i: 'away', x: 3, y: 11, w: 1, h: 3 },
          { i: 'graph-1', x: 0, y: 10, w: 2, h: 5 },
          { i: 'bedroom', x: 2, y: 12, w: 1, h: 6 },
          { i: 'dining', x: 3, y: 14, w: 1, h: 5 },
          { i: 'office', x: 0, y: 15, w: 1, h: 5 },
          { i: 'energy', x: 1, y: 15, w: 1, h: 5 },
        ];
        const saved = await client.updateDashboard(current.data.layout_version, doc);
        if (!saved.success) throw new Error(saved.error || 'Could not initialize the demo dashboard.');
      })().catch((error) => { dashboardReady = null; throw error; });
    }
    await dashboardReady;
    return client.getDashboard();
  };
  const mqtt = {
    onStatus(callback) {
      queueMicrotask(() => callback({ connected: true, status: 'connected' }));
      return () => {};
    },
    subscribe(filter, handler, options = {}) {
      const entry = { filter, handler };
      mqttListeners.add(entry);
      queueMicrotask(() => { if (mqttListeners.has(entry)) options.onSubscribed?.({ filter }); });
      return () => mqttListeners.delete(entry);
    },
    isConnected: () => true,
    publish(topic, payload) {
      const id = topic.replace('homenavi/hdp/device/command/', '');
      const event = JSON.parse(payload);
      void sendCommand(id, { state: event.args, correlation_id: event.corr });
    },
  };
  const webSocket = (url) => {
    const path = new URL(url, window.location.origin).pathname;
    return {
      subscribe(callback) {
        if (!socketListeners.has(path)) socketListeners.set(path, new Set());
        socketListeners.get(path).add(callback);
        return () => socketListeners.get(path)?.delete(callback);
      },
      onStatus(callback) {
        queueMicrotask(() => callback({ status: 'open', url }));
        return () => {};
      },
      send: () => false,
      reconnect: () => {},
    };
  };

  const request = async (method, rawUrl, body = {}, params = {}) => {
    const url = new URL(rawUrl, window.location.origin);
    Object.entries(params || {}).forEach(([key, value]) => { if (value != null) url.searchParams.set(key, String(value)); });
    const path = url.pathname;
    const get = method === 'GET';
    const post = method === 'POST';
    const patch = method === 'PATCH';
    const put = method === 'PUT';
    const del = method === 'DELETE';
    let result;
    if (path === '/integrations/install' && post) result = { success: false, status: 403, error: 'Integration installation is unavailable in the browser demo.', data: { error: 'Integration installation is unavailable in the browser demo.' } };
    else if (path === '/api/auth/refresh') result = ok({});
    else if (path === '/api/auth/me') result = await client.getMe();
    else if (path === '/api/auth/users' && get) result = await client.listUsers({ q: url.searchParams.get('q') || '', page: Number(url.searchParams.get('page') || 1), pageSize: Number(url.searchParams.get('page_size') || 25) });
    else if (path === '/api/auth/oauth/consents') result = ok({ consents: [] });
    else if (path === '/api/hdp/devices' && get) result = await client.listDevices();
    else if (path === '/api/hdp/pairing-config' && get) result = ok([{ protocol: 'demo', label: 'Demo device', schema_version: '1', supported: true, notes: 'This is a simulation. No real device will be added.', cta_label: 'Start mock pairing' }]);
    else if (path === '/api/hdp/integrations' && get) result = ok([{ protocol: 'demo', label: 'Demo device', status: 'active' }]);
    else if (path === '/api/hdp/pairings' && get) result = ok(pairingSession ? [pairingSession] : []);
    else if (path === '/api/hdp/pairings' && post) {
      if (body.protocol !== 'demo') result = { success: false, status: 400, error: 'Only demo pairing is available.', data: { error: 'Only demo pairing is available.' } };
      else if (pairingSession?.active) result = { success: false, status: 409, error: 'Mock pairing is already active.', data: { error: 'Mock pairing is already active.' } };
      else {
        stopPairingTimers();
        const startedAt = Date.now();
        pairingSession = { id: `demo-pairing-${startedAt}`, protocol: 'demo', status: 'active', active: true, started_at: new Date(startedAt).toISOString(), expires_at: new Date(startedAt + 180000).toISOString(), added_devices: [] };
        pairingTimers = [setTimeout(() => updatePairing('device_detected'), 1200), setTimeout(() => updatePairing('interviewing'), 2600), setTimeout(() => updatePairing('completed'), 4200)];
        result = ok({ ...pairingSession }, 201);
      }
    }
    else if (path === '/api/hdp/pairings' && del) {
      if (url.searchParams.get('protocol') !== 'demo' || !pairingSession?.active) result = { success: false, status: 404, error: 'No active mock pairing.', data: { error: 'No active mock pairing.' } };
      else { stopPairingTimers(); updatePairing('stopped'); result = ok({ stopped: true }); }
    }
    else if (path === '/api/ers/devices' && get) result = await client.listErsDevices();
    else if (path === '/api/ers/devices' && post) result = await client.createErsDevice(body);
    else if (path === '/api/ers/groups' && get) result = await client.listErsGroups();
    else if (path === '/api/ers/groups' && post) result = await client.createErsGroup(body);
    else if (path === '/api/ers/rooms' && get) result = await client.listErsRooms();
    else if (path === '/api/ers/rooms' && post) result = await client.createErsRoom(body);
    else if (path === '/api/ers/tags' && get) result = await client.listErsTags();
    else if (path === '/api/ers/tags' && post) result = await client.createErsTag(body);
    else if (path === '/api/dashboard/me' && get) result = await getDashboard();
    else if (path === '/api/dashboard/me' && put) result = await client.updateDashboard(body.layout_version, body.doc);
    else if (path === '/api/widgets/catalog') result = ok([{ id: SPOTIFY_WIDGET, display_name: 'Spotify', icon: 'spotify', description: 'Simulated music player', default_height: 5, preferred_span_by_cols: { 1: 1, 2: 2, 4: 2 } }]);
    else if (path === '/api/weather' && get) result = await client.getWeather();
    else if (path === '/api/weather/search') result = ok([]);
    else if (path === '/api/history/state') result = await client.listStatePoints(url.searchParams.get('device_id') || '', { from: url.searchParams.get('from') || undefined, to: url.searchParams.get('to') || undefined, limit: Number(url.searchParams.get('limit') || 1000), order: url.searchParams.get('order') || 'asc' });
    else if (path === '/api/automation/workflows' && get) result = await client.listWorkflows();
    else if (path === '/api/automation/workflows' && post) result = await client.createWorkflow(body);
    else if (path === '/api/automation/nodes') result = ok({ nodes: [] });
    else if (path === '/integrations/registry.json') {
      const query = (url.searchParams.get('q') || '').toLowerCase();
      const integrations = spotify.display_name.toLowerCase().includes(query) ? [spotify] : [];
      result = ok({ integrations, total: integrations.length, total_pages: 1 });
    } else if (path === '/api/integrations' && get) result = ok({ integrations: marketplace });
    else {
      const command = path.match(/^\/api\/hdp\/devices\/(.+)\/commands$/);
      const device = path.match(/^\/api\/ers\/devices\/([^/]+)$/);
      const room = path.match(/^\/api\/ers\/rooms\/([^/]+)$/);
      const workflow = path.match(/^\/api\/automation\/workflows\/([^/]+)(?:\/(enable|disable|run|runs))?$/);
      const run = path.match(/^\/api\/automation\/runs\/([^/]+)$/);
      if (command && post) result = await sendCommand(decodeURIComponent(command[1]), body);
      else if (device && patch) result = await client.patchErsDevice(decodeURIComponent(device[1]), body);
      else if (room && patch) result = await client.patchErsRoom(decodeURIComponent(room[1]), body);
      else if (workflow) {
        const id = decodeURIComponent(workflow[1]);
        const action = workflow[2];
        if (!action && get) result = await client.getWorkflow(id);
        else if (!action && put) result = await client.updateWorkflow(id, body.definition, body.name);
        else if (action === 'enable' && post) result = await client.enableWorkflow(id);
        else if (action === 'disable' && post) result = await client.disableWorkflow(id);
        else if (action === 'runs' && get) result = await client.listRuns(id);
        else if (action === 'run' && post) {
          result = await client.runWorkflow(id);
          if (result.success) setTimeout(() => notifySocket(`/ws/automation/runs/${result.data.run_id}`, { type: 'run_finished', run_id: result.data.run_id, status: 'success' }), 1300);
        }
      } else if (run && get) result = await client.getRun(decodeURIComponent(run[1]));
      else if (path.startsWith('/api/ers/tags/') && del) result = await client.deleteErsTag(decodeURIComponent(path.split('/').pop()));
    }
    if (!result) return missing(path);
    if (result.success && !get && path.startsWith('/api/ers/')) notifySocket('/ws/ers', { type: 'inventory_changed' });
    return result;
  };

  return { client, request, mqtt, webSocket };
}

export function installDemo() {
  const demo = createBrowserDemo();
  globalThis.__HOMENAVI_DEMO__ = demo;
  installDemoAdapter(async (config) => {
    const body = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data;
    const result = await demo.request((config.method || 'get').toUpperCase(), config.url, body, config.params);
    const response = { data: result.data, status: result.status, statusText: result.success ? 'OK' : result.error, headers: {}, config };
    if (!result.success) {
      const error = new Error(result.error);
      error.response = response;
      error.config = config;
      throw error;
    }
    return response;
  });
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input, options = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, window.location.origin);
    if (url.origin === window.location.origin && !url.pathname.startsWith('/api/') && !url.pathname.startsWith('/integrations/')) return nativeFetch(input, options);
    if (url.origin !== window.location.origin) return new Response('External services are disabled in demo mode.', { status: 403 });
    const body = typeof options.body === 'string' && options.body ? JSON.parse(options.body) : {};
    const result = await demo.request((options.method || 'GET').toUpperCase(), url.href, body);
    return new Response(JSON.stringify(result.data ?? { error: result.error }), { status: result.status, headers: { 'Content-Type': 'application/json' } });
  };
}

export { SPOTIFY_WIDGET };

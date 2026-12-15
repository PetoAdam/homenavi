import type { ApiResult, HomenaviClient } from '@/lib/clientTypes';
import { assertPreservable, parseDefinition, validateWorkflow } from '@/components/automations/workflowEdit';

const ok = (data: any, status = 200): ApiResult => ({ success: true, status, data });
const fail = (status: number, error: string): ApiResult => ({ success: false, status, data: { error }, error });
const now = () => new Date().toISOString();
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
type DemoDevice = { id: string; name: string; room_id: string; meta: { map: { x: number | null; y: number | null; favorite_fields: string[] } }; tags: { id: string; slug: string; name: string }[]; hdp_external_ids: string[] };

const lightCapabilities = (temperatureRange = true) => [
  { id: 'on', property: 'on', name: 'Power', kind: 'binary', value_type: 'boolean', access: { read: true, write: true } },
  { id: 'brightness', property: 'brightness', name: 'Brightness', kind: 'numeric', value_type: 'number', unit: '', range: { min: 0, max: 254, step: 1 }, access: { read: true, write: true } },
  ...(temperatureRange ? [{ id: 'color_temp', property: 'color_temp', name: 'Color temperature', kind: 'numeric', value_type: 'number', unit: 'mired', range: { min: 153, max: 500, step: 1 }, access: { read: true, write: true } }] : []),
];

const lightInputs = (temperatureRange = true) => [
  { id: 'on', type: 'toggle', label: 'Power', property: 'on', capability_id: 'on' },
  { id: 'brightness', type: 'slider', label: 'Brightness', property: 'brightness', capability_id: 'brightness', range: { min: 0, max: 254, step: 1 } },
  ...(temperatureRange ? [{ id: 'color_temp', type: 'slider', label: 'Color temperature', property: 'color_temp', capability_id: 'color_temp', range: { min: 153, max: 500, step: 1 } }] : []),
];

function createDemoState() {
  const hdpDevices = [
    { id: 'hdp-1', device_id: 'zigbee/0x00124b0000000001', protocol: 'zigbee', external_id: '0x00124b0000000001', type: 'light', manufacturer: 'Demo', model: 'Ambience bulb', description: 'Dimmable light', icon: 'bulb', capabilities: lightCapabilities(), inputs: lightInputs(), configuration: { ready: true, status: 'configured' }, online: true, last_seen: now(), state: { on: true, brightness: 190, color_temp: 370 }, state_updated_at: now() },
    { id: 'hdp-2', device_id: 'zigbee/0x00124b0000000002', protocol: 'zigbee', external_id: '0x00124b0000000002', type: 'light', manufacturer: 'Demo', model: 'Pendant', description: 'Kitchen pendant', icon: 'bulb', capabilities: lightCapabilities(), inputs: lightInputs(), configuration: { ready: true, status: 'configured' }, online: true, last_seen: now(), state: { on: false, brightness: 160, color_temp: 330 }, state_updated_at: now() },
    { id: 'hdp-3', device_id: 'wifi/coffee-plug', protocol: 'wifi', external_id: 'coffee-plug', type: 'plug', manufacturer: 'Demo', model: 'Smart plug', description: 'Smart plug', icon: 'plug', capabilities: [{ id: 'on', property: 'on', kind: 'binary', value_type: 'boolean', access: { write: true } }, { id: 'power', property: 'power', kind: 'numeric', value_type: 'number', unit: 'W', access: { read: true } }, { id: 'energy', property: 'energy', kind: 'numeric', value_type: 'number', unit: 'kWh', access: { read: true } }], inputs: [{ id: 'on', type: 'toggle', label: 'Power', property: 'on' }], configuration: { ready: true, status: 'configured' }, online: true, last_seen: now(), state: { on: true, power: 48, energy: 0.4 }, state_updated_at: now() },
    { id: 'hdp-4', device_id: 'wifi/living-speaker', protocol: 'wifi', external_id: 'living-speaker', type: 'speaker', manufacturer: 'Demo', model: 'Speaker', description: 'Speaker', icon: 'music', capabilities: [{ id: 'on', property: 'on', kind: 'binary', value_type: 'boolean', access: { write: true } }, { id: 'volume', property: 'volume', kind: 'numeric', value_type: 'number', unit: '%', range: { min: 0, max: 100 }, access: { write: true } }], inputs: [{ id: 'on', type: 'toggle', label: 'Power', property: 'on' }, { id: 'volume', type: 'slider', label: 'Volume', property: 'volume', range: { min: 0, max: 100, step: 1 } }], configuration: { ready: true, status: 'configured' }, online: false, last_seen: new Date(Date.now() - 3600_000).toISOString(), state: { on: false, volume: 35 }, state_updated_at: new Date(Date.now() - 3600_000).toISOString() },
    { id: 'hdp-5', device_id: 'zigbee/0x00124b0000000005', protocol: 'zigbee', external_id: '0x00124b0000000005', type: 'light', manufacturer: 'Demo', model: 'Accent', description: 'Accent light', icon: 'bulb', capabilities: lightCapabilities(false), inputs: lightInputs(false), configuration: { ready: true, status: 'configured' }, online: true, last_seen: now(), state: { on: false, brightness: 100 }, state_updated_at: now() },
    { id: 'hdp-6', device_id: 'zigbee/0x00124b0000000006', protocol: 'zigbee', external_id: '0x00124b0000000006', type: 'sensor', manufacturer: 'Demo', model: 'Climate sensor', description: 'Temperature and humidity sensor', icon: 'thermometer', capabilities: [{ id: 'temperature', property: 'temperature', kind: 'numeric', value_type: 'number', unit: '°C', access: { read: true } }, { id: 'humidity', property: 'humidity', kind: 'numeric', value_type: 'number', unit: '%', access: { read: true } }, { id: 'battery', property: 'battery', kind: 'numeric', value_type: 'number', unit: '%', access: { read: true } }], inputs: [], configuration: { ready: true, status: 'configured' }, online: true, last_seen: now(), state: { temperature: 21.5, humidity: 44, battery: 88 }, state_updated_at: now() },
  ];
  const rooms = [
    { id: 'room-living', slug: 'living-room', name: 'Living room', sort_order: 1, meta: { map: { points: [{ x: 0, y: 0 }, { x: 420, y: 0 }, { x: 420, y: 340 }, { x: 0, y: 340 }] } } },
    { id: 'room-kitchen', slug: 'kitchen', name: 'Kitchen', sort_order: 2, meta: { map: { points: [{ x: 430, y: 0 }, { x: 700, y: 0 }, { x: 700, y: 180 }, { x: 430, y: 180 }] } } },
    { id: 'room-bedroom', slug: 'bedroom', name: 'Bedroom', sort_order: 3, meta: { map: { points: [{ x: 430, y: 190 }, { x: 700, y: 190 }, { x: 700, y: 340 }, { x: 430, y: 340 }] } } },
  ];
  const tag = (id: string, name: string) => ({ id, slug: id, name });
  const ersDevices: DemoDevice[] = [
    { id: 'ers-lamp', name: 'Living room lamp', room_id: 'room-living', meta: { map: { x: 120, y: 120, favorite_fields: ['brightness', 'color_temp'] } }, tags: [tag('lighting', 'Lighting')], hdp_external_ids: ['zigbee/0x00124b0000000001'] },
    { id: 'ers-pendant', name: 'Kitchen pendant', room_id: 'room-kitchen', meta: { map: { x: 520, y: 80, favorite_fields: ['brightness', 'color_temp'] } }, tags: [tag('lighting', 'Lighting'), tag('kitchen', 'Kitchen')], hdp_external_ids: ['zigbee/0x00124b0000000002'] },
    { id: 'ers-plug', name: 'Coffee corner', room_id: 'room-kitchen', meta: { map: { x: 640, y: 120, favorite_fields: ['power', 'energy'] } }, tags: [tag('kitchen', 'Kitchen')], hdp_external_ids: ['wifi/coffee-plug'] },
    { id: 'ers-speaker', name: 'Living room speaker', room_id: 'room-living', meta: { map: { x: 320, y: 260, favorite_fields: ['volume'] } }, tags: [tag('media', 'Media')], hdp_external_ids: ['wifi/living-speaker'] },
    { id: 'ers-accent', name: 'Accent light', room_id: 'room-living', meta: { map: { x: 60, y: 280, favorite_fields: ['brightness'] } }, tags: [tag('lighting', 'Lighting')], hdp_external_ids: ['zigbee/0x00124b0000000005'] },
    { id: 'ers-climate', name: 'Living room climate', room_id: 'room-living', meta: { map: { x: 220, y: 60, favorite_fields: ['temperature', 'humidity'] } }, tags: [tag('climate', 'Climate')], hdp_external_ids: ['zigbee/0x00124b0000000006'] },
  ];
  const groupView = (id: string, name: string, deviceIds: string[]) => ({
    id,
    slug: id,
    name,
    description: '',
    meta: {},
    devices: ersDevices.filter((device) => deviceIds.includes(device.id)),
    device_ids: deviceIds,
    hdp_external_ids: ersDevices.filter((device) => deviceIds.includes(device.id)).flatMap((device) => device.hdp_external_ids),
  });
  const groups = [groupView('group-living', 'Living room lights', ['ers-lamp', 'ers-accent']), groupView('group-kitchen', 'Kitchen essentials', ['ers-pendant', 'ers-plug'])];
  const workflows = [
    { id: 'wf-morning', name: 'Good morning', enabled: true, sort_order: 0, source_kind: 'graph', definition: { version: 'automation', nodes: [{ id: 'manual', kind: 'trigger.manual', x: 0, y: 0 }, { id: 'schedule', kind: 'trigger.schedule', x: 0, y: 80, data: { cron: '0 0 7 * * *' } }, { id: 'lights', kind: 'action.send_command', x: 200, y: 0, data: { command: 'turn on', targets: { type: 'selector', selector: 'group:Living room lights' } } }], edges: [{ from: 'manual', to: 'lights' }, { from: 'schedule', to: 'lights' }] } },
    { id: 'wf-evening', name: 'Evening wind down', enabled: true, sort_order: 1, source_kind: 'graph', definition: { version: 'automation', nodes: [{ id: 'schedule', kind: 'trigger.schedule', x: 0, y: 0, data: { cron: '0 30 18 * * *' } }, { id: 'dim', kind: 'action.send_command', x: 200, y: 0, data: { command: 'dim lights', targets: { type: 'selector', selector: 'tag:lighting' } } }], edges: [{ from: 'schedule', to: 'dim' }] } },
    { id: 'wf-away', name: 'Away from home', enabled: false, sort_order: 2, source_kind: 'graph', definition: { version: 'automation', nodes: [{ id: 'manual', kind: 'trigger.manual', x: 0, y: 0 }, { id: 'off', kind: 'action.send_command', x: 200, y: 0, data: { command: 'turn off', targets: { type: 'selector', selector: 'tag:lighting' } } }], edges: [{ from: 'manual', to: 'off' }] } },
  ];
  const runs: Record<string, any[]> = {
    'wf-morning': [{ id: 'run-1', workflow_id: 'wf-morning', status: 'success', started_at: new Date(Date.now() - 6 * 3600_000).toISOString(), finished_at: new Date(Date.now() - 6 * 3600_000 + 1200).toISOString() }],
    'wf-evening': [{ id: 'run-2', workflow_id: 'wf-evening', status: 'success', started_at: new Date(Date.now() - 20 * 3600_000).toISOString() }],
    'wf-away': [],
  };
  const dashboard = {
    dashboard_id: 'demo-dashboard',
    layout_version: 1,
    doc: {
      items: [
        { instance_id: 'weather-1', widget_type: 'homenavi.weather', enabled: true, settings: { city: 'Budapest', unit: 'c' } },
        { instance_id: 'quick-1', widget_type: 'homenavi.device.multi', enabled: true, settings: { title: 'Quick controls', device_ids: ['ers-lamp', 'ers-pendant', 'ers-plug', 'ers-speaker'] } },
        { instance_id: 'graph-1', widget_type: 'homenavi.device.graph', enabled: true, settings: { ers_device_id: 'ers-climate', metric: 'temperature' } },
        { instance_id: 'group-1', widget_type: 'homenavi.group.controls', enabled: true, settings: { group_ids: ['group-living'] } },
        { instance_id: 'map-1', widget_type: 'homenavi.map', enabled: true, settings: {} },
        { instance_id: 'automation-1', widget_type: 'homenavi.automation.manual_trigger', enabled: true, settings: { workflow_id: 'wf-morning' } },
      ],
      layouts_by_cols: {
        1: [
          { i: 'weather-1', x: 0, y: 0, w: 1, h: 5 },
          { i: 'quick-1', x: 0, y: 5, w: 1, h: 7 },
          { i: 'graph-1', x: 0, y: 12, w: 1, h: 5 },
          { i: 'group-1', x: 0, y: 17, w: 1, h: 5 },
          { i: 'map-1', x: 0, y: 22, w: 1, h: 7 },
          { i: 'automation-1', x: 0, y: 29, w: 1, h: 5 },
        ],
        4: [
          { i: 'weather-1', x: 0, y: 0, w: 2, h: 5 },
          { i: 'quick-1', x: 2, y: 0, w: 2, h: 7 },
          { i: 'graph-1', x: 0, y: 7, w: 2, h: 5 },
          { i: 'group-1', x: 2, y: 7, w: 2, h: 5 },
          { i: 'map-1', x: 0, y: 12, w: 2, h: 7 },
          { i: 'automation-1', x: 2, y: 12, w: 2, h: 5 },
        ],
      },
    },
  };
  return { hdpDevices, ersDevices, groups, rooms, workflows, runs, dashboard };
}

export const DEMO_SERVER_URL = 'demo://homenavi';

export function createDemoClient(): HomenaviClient & { reset: () => void } {
  let state = createDemoState();
  const findHdp = (id: string) => state.hdpDevices.find((device) => device.device_id === id);
  return {
    baseUrl: DEMO_SERVER_URL,
    reset: () => { state = createDemoState(); },
    getBootstrap: async () => ok({ schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'demo-home', name: 'Demo home', version: 'demo', api_version: '1', min_mobile_app_version: '1.0.0' }, origin: { canonical_url: DEMO_SERVER_URL }, auth: { password: { enabled: true, password_reset_enabled: false }, google: { enabled: false }, two_factor: { methods: [] }, mobile_session_mode: 'demo' }, features: { local_discovery: false } }),
    validateServer: async () => ok({ schema: 'homenavi.mobile.validation.v1', ok: true, server_id: 'demo-home', compatible: true }),
    loginStart: async () => ok({}),
    loginFinish: async () => ok({}),
    requestPasswordReset: async () => fail(404, 'Password reset is not available in the demo home.'),
    exchangeGoogleMobileCode: async () => fail(404, 'Google sign-in is not available in the demo home.'),
    logout: async () => ok({}),
    getMe: async () => ok({ id: 'demo-user', first_name: 'Alex', user_name: 'alex', email: 'alex@example.com', role: 'admin' }),
    listDevices: async () => ok(clone(state.hdpDevices)),
    sendDeviceCommand: async (deviceId: string, payload: any) => {
      const device = findHdp(deviceId);
      if (!device) return fail(404, 'device not found');
      if (!device.online) return fail(409, 'device unavailable');
      const patch = { ...(payload?.state || {}) };
      delete patch.transition_ms;
      setTimeout(() => {
        device.state = { ...device.state, ...patch };
        device.state_updated_at = now();
        device.last_seen = now();
      }, 450);
      return ok({ status: 'queued', device_id: deviceId, correlation_id: payload?.correlation_id }, 202);
    },
    listErsDevices: async () => ok(clone(state.ersDevices)),
    createErsDevice: async ({ name }) => {
      if (!name.trim()) return fail(400, 'Device name is required.');
      const item: DemoDevice = { id: `ers-${Date.now()}`, name: name.trim(), room_id: '', meta: { map: { x: null, y: null, favorite_fields: [] } }, tags: [], hdp_external_ids: [] };
      state.ersDevices.push(item);
      return ok(clone(item), 201);
    },
    setErsDeviceBindings: async (id, ids) => {
      const item = state.ersDevices.find((device) => device.id === id);
      if (!item) return fail(404, 'Device not found.');
      item.hdp_external_ids = [...ids];
      return ok(clone(item));
    },
    listErsGroups: async () => ok(clone(state.groups)),
    createErsGroup: async ({ name, device_ids }) => {
      if (!name.trim()) return fail(400, 'Group name is required.');
      const group = { id: `group-${Date.now()}`, slug: name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: name.trim(), description: '', meta: {}, devices: state.ersDevices.filter((device) => device_ids.includes(device.id)), device_ids, hdp_external_ids: [] };
      state.groups.push(group);
      return ok(clone(group), 201);
    },
    listErsRooms: async () => ok(clone(state.rooms)),
    createErsRoom: async ({ name, meta }) => {
      if (!name.trim()) return fail(400, 'Room name is required.');
      const room = { id: `room-${Date.now()}`, slug: '', name: name.trim(), sort_order: state.rooms.length, meta: clone(meta) as typeof state.rooms[number]['meta'] };
      state.rooms.push(room);
      return ok(clone(room), 201);
    },
    patchErsRoom: async (id, patch: any) => {
      const room = state.rooms.find((item) => item.id === id);
      if (!room) return fail(404, 'Room not found.');
      if (patch.name !== undefined) room.name = patch.name;
      if (patch.meta?.map) room.meta = { ...room.meta, map: { ...room.meta.map, ...clone(patch.meta.map) } };
      return ok(clone(room));
    },
    patchErsDevice: async (id, patch: any) => {
      const device = state.ersDevices.find((item) => item.id === id);
      if (!device) return fail(404, 'Device not found.');
      if (patch.room_id !== undefined) device.room_id = patch.room_id;
      if (patch.meta?.map) device.meta = { ...device.meta, map: { ...device.meta.map, ...clone(patch.meta.map) } };
      return ok(clone(device));
    },
    listErsTags: async () => ok([]),
    getDashboard: async () => ok(clone(state.dashboard)),
    updateDashboard: async (layoutVersion: number, doc: any) => {
      if (layoutVersion !== state.dashboard.layout_version) return fail(409, 'dashboard version conflict');
      state.dashboard = { ...state.dashboard, layout_version: layoutVersion + 1, doc };
      return ok(clone(state.dashboard));
    },
    getWidgetCatalog: async () => ok([]),
    getWeather: async () => ok({ city: 'Budapest', current: { temp_c: 22, hi_c: 24, lo_c: 16, desc: 'Partly cloudy', icon: 'cloud_sun' }, daily: [{ hour: 15, temp_c: 23, icon: 'sun' }, { hour: 18, temp_c: 21, icon: 'cloud_sun' }, { hour: 21, temp_c: 18, icon: 'cloud' }], weekly: [] }),
    listStatePoints: async (deviceId: string) => {
      const device = findHdp(deviceId);
      if (!device) return ok({ points: [] });
      const start = Date.now() - 24 * 3600_000;
      const points = Array.from({ length: 25 }, (_, index) => ({ ts: new Date(start + index * 3600_000).toISOString(), payload: { state: { temperature: Math.round((19.4 + Math.sin(index / 4) * 1.2 + index * 0.06) * 10) / 10 } } }));
      return ok({ points });
    },
    listWorkflows: async () => ok({ workflows: clone(state.workflows) }),
    createWorkflow: async ({ name, definition }) => {
      try { validateWorkflow(parseDefinition(definition)); } catch (error) { return fail(400, error instanceof Error ? error.message : 'Invalid workflow.'); }
      const workflow = { id: `wf-${Date.now()}`, name: name.trim(), enabled: false, sort_order: state.workflows.length, source_kind: 'graph', definition: clone(definition) as typeof state.workflows[number]['definition'] };
      state.workflows.push(workflow);
      return ok(clone(workflow), 201);
    },
    getWorkflow: async (id: string) => {
      const workflow = state.workflows.find((item) => item.id === id);
      return workflow ? ok(clone(workflow)) : fail(404, 'workflow not found');
    },
    updateWorkflow: async (id: string, definition: unknown) => {
      const workflow = state.workflows.find((item) => item.id === id);
      if (!workflow) return fail(404, 'workflow not found');
      try {
        const parsed = parseDefinition(definition);
        assertPreservable(parsed);
        validateWorkflow(parsed);
      } catch (error) {
        return fail(400, error instanceof Error ? error.message : 'invalid workflow');
      }
      workflow.definition = clone(definition) as typeof workflow.definition;
      return ok(clone(workflow));
    },
    enableWorkflow: async (id: string) => { const workflow = state.workflows.find((item) => item.id === id); if (workflow) workflow.enabled = true; return ok({ enabled: true }); },
    disableWorkflow: async (id: string) => { const workflow = state.workflows.find((item) => item.id === id); if (workflow) workflow.enabled = false; return ok({ enabled: false }); },
    runWorkflow: async (id: string) => {
      const workflow = state.workflows.find((item) => item.id === id);
      const manual = workflow?.definition.nodes.some((node: any) => node.kind === 'trigger.manual');
      if (!workflow?.enabled) return fail(400, 'workflow disabled');
      if (!manual) return fail(400, 'no manual trigger');
      const run = { id: `run-${Date.now()}`, workflow_id: id, status: 'running', started_at: now() } as any;
      state.runs[id] = [run, ...(state.runs[id] || [])];
      setTimeout(() => { run.status = 'success'; run.finished_at = now(); }, 1200);
      return ok({ queued: true, run_id: run.id });
    },
    listRuns: async (id: string) => ok({ runs: clone(state.runs[id] || []) }),
    getRun: async (runId: string) => {
      const run = Object.values(state.runs).flat().find((item: any) => item.id === runId);
      return run ? ok({ run: clone(run), steps: [] }) : fail(404, 'run not found');
    },
    getIntegrationRegistry: async () => ok({ integrations: [{ id: 'spotify', display_name: 'Spotify', icon: 'spotify' }] }),
  };
}

export type { HomenaviClient };

import type { ApiResult, HomenaviClient } from '../../../mobile/src/lib/clientTypes';
import { assertPreservable, parseDefinition, validateWorkflow } from './workflowEdit';

const ok = (data: any, status = 200): ApiResult => ({ success: true, status, data });
const fail = (status: number, error: string): ApiResult => ({ success: false, status, data: { error }, error });
const now = () => new Date().toISOString();
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
type DemoDevice = { id: string; name: string; room_id: string; meta: { map: { x: number | null; y: number | null; favorite_fields: string[] }; presentation?: Record<string, Record<string, string>> }; tags: { id: string; slug: string; name: string }[]; hdp_external_ids: string[] };
type DemoHdpDevice = { id: string; device_id: string; protocol: string; external_id: string; type: string; manufacturer: string; model: string; description: string; icon: string; capabilities: Record<string, unknown>[]; inputs: Record<string, unknown>[]; configuration: { ready: boolean; status: string }; online: boolean; last_seen: string; state: Record<string, unknown>; state_updated_at: string };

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

function createDemoState(expanded: boolean) {
  const hdpDevices: DemoHdpDevice[] = [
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
  if (expanded) {
    hdpDevices[4].state = { on: true, brightness: 190 };
    const extraRooms = [
      ['room-office', 'Office', 0, 350, 240, 560],
      ['room-bathroom', 'Bathroom', 250, 350, 420, 560],
      ['room-hallway', 'Hallway', 430, 350, 700, 450],
      ['room-dining', 'Dining room', 710, 0, 970, 220],
      ['room-terrace', 'Terrace', 710, 230, 970, 450],
      ['room-utility', 'Utility room', 430, 460, 700, 560],
    ] as const;
    extraRooms.forEach(([id, name, x1, y1, x2, y2], index) => rooms.push({
      id, slug: id.replace('room-', ''), name, sort_order: index + 4,
      meta: { map: { points: [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }] } },
    }));
    const fixtures = [
      ['desk', 'Desk lamp', 'room-office', 90, 385, 0, ['brightness', 'color_temp']],
      ['office-strip', 'Office light strip', 'room-office', 104, 485, 4, ['brightness']],
      ['office-climate', 'Office climate', 'room-office', 180, 400, 5, ['temperature', 'humidity']],
      ['bedside-left', 'Bedside lamp', 'room-bedroom', 470, 215, 0, ['brightness', 'color_temp']],
      ['bedside-right', 'Reading light', 'room-bedroom', 485, 310, 4, ['brightness']],
      ['bathroom-light', 'Bathroom lights', 'room-bathroom', 330, 420, 0, ['brightness']],
      ['hallway-light', 'Hallway lights', 'room-hallway', 550, 355, 4, ['brightness']],
      ['dining-light', 'Dining pendant', 'room-dining', 820, 95, 0, ['brightness', 'color_temp']],
      ['terrace-light', 'Terrace lights', 'room-terrace', 820, 320, 4, ['brightness']],
      ['terrace-climate', 'Outdoor climate', 'room-terrace', 850, 330, 5, ['temperature', 'humidity']],
      ['laundry', 'Laundry plug', 'room-utility', 550, 510, 2, ['power', 'energy']],
      ['air-purifier', 'Air purifier', 'room-office', 200, 495, 2, ['power', 'energy']],
    ] as const;
    fixtures.forEach(([id, name, roomId, x, y, template, favorites], index) => {
      const source = hdpDevices[template];
      const deviceId = `demo/${id}`;
      hdpDevices.push({ ...clone(source), id: `hdp-${id}`, device_id: deviceId, protocol: 'demo', external_id: id, description: name,
        state: { ...clone(source.state), ...(template === 5 ? { temperature: index === 9 ? 17.8 : 21.1, humidity: 48 } : {}), ...(template === 0 || template === 4 ? { on: index % 3 !== 0, brightness: 140 + index * 6 } : {}) } });
      ersDevices.push({ id: `ers-${id}`, name, room_id: roomId, meta: { map: { x, y, favorite_fields: [...favorites] } }, tags: [tag(template === 5 ? 'climate' : template === 2 ? 'energy' : 'lighting', template === 5 ? 'Climate' : template === 2 ? 'Energy' : 'Lighting')], hdp_external_ids: [deviceId] });
    });
    const thermostatId = 'demo/thermostat';
    hdpDevices.push({
      id: 'hdp-thermostat', device_id: thermostatId, protocol: 'demo', external_id: 'thermostat', type: 'thermostat', manufacturer: 'Demo', model: 'Smart thermostat', description: 'Heating control', icon: 'thermometer',
      capabilities: [
        { id: 'on', property: 'on', name: 'Power', kind: 'binary', value_type: 'boolean', access: { read: true, write: true } },
        { id: 'target_temperature', property: 'target_temperature', name: 'Target temperature', kind: 'numeric', value_type: 'number', unit: '°C', range: { min: 16, max: 28, step: 0.5 }, access: { read: true, write: true } },
        { id: 'temperature', property: 'temperature', name: 'Temperature', kind: 'numeric', value_type: 'number', unit: '°C', access: { read: true } },
      ],
      inputs: [{ id: 'on', type: 'toggle', label: 'Power', property: 'on' }, { id: 'target_temperature', type: 'number', label: 'Target temperature', property: 'target_temperature', range: { min: 16, max: 28, step: 0.5 } }],
      configuration: { ready: true, status: 'configured' }, online: true, last_seen: now(), state: { on: true, target_temperature: 21.5, temperature: 21.1 }, state_updated_at: now(),
    });
    ersDevices.push({ id: 'ers-thermostat', name: 'Home thermostat', room_id: 'room-hallway', meta: { map: { x: 570, y: 420, favorite_fields: ['target_temperature', 'temperature'] } }, tags: [tag('climate', 'Climate')], hdp_external_ids: [thermostatId] });
  }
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
  if (expanded) groups.push(
    groupView('group-bedroom', 'Bedroom lighting', ['ers-bedside-left', 'ers-bedside-right']),
    groupView('group-office', 'Office essentials', ['ers-desk', 'ers-office-strip', 'ers-air-purifier']),
    groupView('group-evening', 'Evening ambience', ['ers-lamp', 'ers-accent', 'ers-dining-light', 'ers-terrace-light']),
  );
  const workflows = [
    { id: 'wf-morning', name: 'Good morning', enabled: true, sort_order: 0, source_kind: 'graph', definition: { version: 'automation', nodes: [{ id: 'manual', kind: 'trigger.manual', x: 0, y: 0 }, { id: 'schedule', kind: 'trigger.schedule', x: 0, y: 160, data: { cron: '0 0 7 * * *', ui: { schedule_mode: 'cron' } } }, { id: 'lights', kind: 'action.send_command', x: 380, y: 80, data: { command: 'turn on', targets: { type: 'selector', selector: 'group:Living room lights' } } }], edges: [{ from: 'manual', to: 'lights' }, { from: 'schedule', to: 'lights' }] } },
    { id: 'wf-evening', name: 'Evening wind down', enabled: true, sort_order: 1, source_kind: 'graph', definition: { version: 'automation', nodes: [{ id: 'schedule', kind: 'trigger.schedule', x: 0, y: 0, data: { cron: '0 30 18 * * *', ui: { schedule_mode: 'cron' } } }, { id: 'dim', kind: 'action.send_command', x: 380, y: 0, data: { command: 'dim lights', targets: { type: 'selector', selector: 'tag:lighting' } } }], edges: [{ from: 'schedule', to: 'dim' }] } },
    { id: 'wf-away', name: 'Away from home', enabled: false, sort_order: 2, source_kind: 'graph', definition: { version: 'automation', nodes: [{ id: 'manual', kind: 'trigger.manual', x: 0, y: 0 }, { id: 'off', kind: 'action.send_command', x: 380, y: 0, data: { command: 'turn off', targets: { type: 'selector', selector: 'tag:lighting' } } }], edges: [{ from: 'manual', to: 'off' }] } },
  ];
  if (expanded) {
    Object.assign(workflows[0], { definition: { version: 'automation', nodes: [
      { id: 'manual', kind: 'trigger.manual', x: 0, y: 0 },
      { id: 'schedule', kind: 'trigger.schedule', x: 0, y: 160, data: { cron: '0 0 7 * * *', ui: { schedule_mode: 'cron' } } },
      { id: 'living-lights', kind: 'action.send_command', x: 300, y: 80, data: { command: 'turn on', targets: { type: 'selector', selector: 'group:Living room lights' }, args: { on: true, brightness: 180 } } },
      { id: 'wait', kind: 'logic.sleep', x: 580, y: 80, data: { duration_sec: 30 } },
      { id: 'kitchen-light', kind: 'action.send_command', x: 850, y: 80, data: { command: 'turn on', targets: { type: 'device', ids: ['zigbee/0x00124b0000000002'] }, args: { on: true, brightness: 160 } } },
    ], edges: [{ from: 'manual', to: 'living-lights' }, { from: 'schedule', to: 'living-lights' }, { from: 'living-lights', to: 'wait' }, { from: 'wait', to: 'kitchen-light' }] } });
    Object.assign(workflows[1], { definition: { version: 'automation', nodes: [
      { id: 'schedule', kind: 'trigger.schedule', x: 0, y: 0, data: { cron: '0 30 18 * * *', ui: { schedule_mode: 'cron' } } },
      { id: 'dim', kind: 'action.send_command', x: 300, y: 0, data: { command: 'dim lights', targets: { type: 'selector', selector: 'group:Evening ambience' }, args: { on: true, brightness: 100 } } },
      { id: 'wait', kind: 'logic.sleep', x: 580, y: 0, data: { duration_sec: 600 } },
      { id: 'bedroom', kind: 'action.send_command', x: 850, y: 0, data: { command: 'turn on', targets: { type: 'selector', selector: 'group:Bedroom lighting' }, args: { on: true, brightness: 75 } } },
    ], edges: [{ from: 'schedule', to: 'dim' }, { from: 'dim', to: 'wait' }, { from: 'wait', to: 'bedroom' }] } });
    Object.assign(workflows[2], { enabled: true, definition: { version: 'automation', nodes: [
      { id: 'manual', kind: 'trigger.manual', x: 0, y: 0 },
      { id: 'lights-off', kind: 'action.send_command', x: 300, y: 0, data: { command: 'turn off', targets: { type: 'selector', selector: 'tag:lighting' }, args: { on: false } } },
      { id: 'wait', kind: 'logic.sleep', x: 580, y: 0, data: { duration_sec: 10 } },
      { id: 'climate', kind: 'action.send_command', x: 850, y: -80, data: { command: 'set temperature', targets: { type: 'device', ids: ['demo/thermostat'] }, args: { target_temperature: 18 } } },
      { id: 'plug-off', kind: 'action.send_command', x: 850, y: 80, data: { command: 'turn off', targets: { type: 'device', ids: ['demo/laundry'] }, args: { on: false } } },
    ], edges: [{ from: 'manual', to: 'lights-off' }, { from: 'lights-off', to: 'wait' }, { from: 'wait', to: 'climate' }, { from: 'wait', to: 'plug-off' }] } });
  }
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
  const tags = [...new Map(ersDevices.flatMap((device) => device.tags).map((item) => [item.id, item])).values()];
  const user = { id: 'demo-user', first_name: 'Alex', last_name: 'Demo', user_name: 'alex', email: 'alex@example.com', role: 'admin', email_confirmed: true, lockout_enabled: false, two_factor_enabled: false, two_factor_type: '', profile_picture_url: '' };
  const users = [user, { id: 'demo-resident', first_name: 'Jamie', last_name: 'Demo', user_name: 'jamie', email: 'jamie@example.com', role: 'resident', email_confirmed: true, lockout_enabled: false, two_factor_enabled: false, two_factor_type: '', profile_picture_url: '' }];
  return { hdpDevices, ersDevices, groups, rooms, tags, workflows, runs, dashboard, user, users };
}

export const DEMO_SERVER_URL = 'demo://homenavi';

export function createDemoClient({ expanded = false }: { expanded?: boolean } = {}): HomenaviClient & { reset: () => void } {
  let state = createDemoState(expanded);
  const findHdp = (id: string) => state.hdpDevices.find((device) => device.device_id === id);
  return {
    baseUrl: DEMO_SERVER_URL,
    reset: () => { state = createDemoState(expanded); },
    getBootstrap: async () => ok({ schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'demo-home', name: 'Demo home', version: 'demo', api_version: '1', min_mobile_app_version: '1.0.0' }, origin: { canonical_url: DEMO_SERVER_URL }, auth: { password: { enabled: true, password_reset_enabled: false }, google: { enabled: false }, two_factor: { methods: [] }, mobile_session_mode: 'demo' }, features: { local_discovery: false } }),
    validateServer: async () => ok({ schema: 'homenavi.mobile.validation.v1', ok: true, server_id: 'demo-home', compatible: true }),
    loginStart: async () => ok({}),
    loginFinish: async () => ok({}),
    requestPasswordReset: async () => fail(404, 'Password reset is not available in the demo home.'),
    exchangeGoogleMobileCode: async () => fail(404, 'Google sign-in is not available in the demo home.'),
    logout: async () => ok({}),
    getMe: async () => ok(clone(state.user)),
    patchUser: async (id, patch) => {
      if (id !== state.user.id) return fail(404, 'User not found.');
      if (!patch.first_name.trim() || !patch.last_name.trim()) return fail(400, 'First and last names are required.');
      state.user.first_name = patch.first_name.trim();
      state.user.last_name = patch.last_name.trim();
      return ok(clone(state.user));
    },
    listUsers: async ({ q, page, pageSize }) => {
      const query = q.trim().toLowerCase();
      const users = state.users.filter((item) => [item.first_name, item.last_name, item.user_name, item.email].some((value) => value.toLowerCase().includes(query)));
      return ok({ users: clone(users.slice((page - 1) * pageSize, page * pageSize)), page, page_size: pageSize, total: users.length, total_pages: Math.ceil(users.length / pageSize) });
    },
    setUserRole: async (id, role) => {
      const item = state.users.find((candidate) => candidate.id === id);
      if (!item) return fail(404, 'User not found.');
      item.role = role;
      return ok({ status: 'ok' });
    },
    setUserLockout: async (id, lock) => {
      const item = state.users.find((candidate) => candidate.id === id);
      if (!item) return fail(404, 'User not found.');
      if (id === state.user.id) return fail(400, 'The demo account cannot be locked.');
      item.lockout_enabled = lock;
      return ok({ status: 'ok' });
    },
    generateAvatar: async () => fail(400, 'Avatar generation is unavailable in the demo home.'),
    uploadProfilePicture: async () => fail(400, 'Photo uploads are unavailable in the demo home.'),
    requestEmailVerification: async () => fail(400, 'Account security is unavailable in the demo home.'),
    confirmEmailVerification: async () => fail(400, 'Account security is unavailable in the demo home.'),
    setupTwoFactor: async () => fail(400, 'Account security is unavailable in the demo home.'),
    cancelTwoFactorSetup: async () => fail(400, 'Account security is unavailable in the demo home.'),
    requestTwoFactorEmail: async () => fail(400, 'Account security is unavailable in the demo home.'),
    verifyTwoFactor: async () => fail(400, 'Account security is unavailable in the demo home.'),
    disableTwoFactor: async () => fail(400, 'Account security is unavailable in the demo home.'),
    changePassword: async () => fail(400, 'Account security is unavailable in the demo home.'),
    listOAuthConsents: async () => ok({ consents: [] }),
    revokeOAuthConsent: async () => fail(404, 'Connected application not found.'),
    listDevices: async () => ok(clone(state.hdpDevices)),
    reconfigureDevice: async () => fail(400, 'Maintenance is unavailable in the demo home.'),
    setDeviceIcon: async (id, icon) => {
      const device = findHdp(id);
      if (!device) return fail(404, 'Device not found.');
      device.icon = icon;
      return ok(clone(device));
    },
    deleteDevice: async (id) => {
      if (!findHdp(id)) return fail(404, 'Device not found.');
      state.hdpDevices = state.hdpDevices.filter((device) => device.device_id !== id);
      const removedIds = new Set<string>();
      state.ersDevices.forEach((device) => {
        if (!device.hdp_external_ids.includes(id)) return;
        device.hdp_external_ids = device.hdp_external_ids.filter((binding) => binding !== id);
        if (!device.hdp_external_ids.length) removedIds.add(device.id);
      });
      state.ersDevices = state.ersDevices.filter((device) => !removedIds.has(device.id));
      state.groups.forEach((group) => {
        group.devices = group.devices.filter((device) => !removedIds.has(device.id));
        group.device_ids = group.device_ids.filter((deviceId) => !removedIds.has(deviceId));
        group.hdp_external_ids = group.hdp_external_ids.filter((binding) => binding !== id);
      });
      return ok({ deleted: true });
    },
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
    setErsDeviceTags: async (id, ids) => {
      const item = state.ersDevices.find((device) => device.id === id);
      if (!item) return fail(404, 'Device not found.');
      const selected = ids.map((tagId) => state.tags.find((tag) => tag.id === tagId));
      if (selected.some((tag) => !tag)) return fail(400, 'Tag not found.');
      item.tags = selected.filter((tag): tag is NonNullable<typeof tag> => Boolean(tag));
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
      if (patch.name !== undefined) {
        if (typeof patch.name !== 'string' || !patch.name.trim()) return fail(400, 'Device name is required.');
        device.name = patch.name.trim();
      }
      if (patch.room_id !== undefined) device.room_id = patch.room_id || '';
      if (patch.meta?.map) device.meta = { ...device.meta, map: { ...device.meta.map, ...clone(patch.meta.map) } };
      if (patch.meta?.presentation) {
        const presentation = clone(device.meta.presentation || {});
        for (const [kind, entries] of Object.entries(patch.meta.presentation)) {
          const section = { ...(presentation[kind] || {}) };
          for (const [key, value] of Object.entries(entries as Record<string, string | null>)) {
            if (value === null) delete section[key];
            else section[key] = value;
          }
          presentation[kind] = section;
        }
        device.meta = { ...device.meta, presentation };
      }
      return ok(clone(device));
    },
    listErsTags: async () => ok(clone(state.tags)),
    createErsTag: async ({ name }) => {
      const trimmed = name.trim();
      if (!trimmed) return fail(400, 'Tag name is required.');
      const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (!slug || state.tags.some((tag) => tag.slug === slug)) return fail(400, 'Tag already exists or its name is invalid.');
      const tag = { id: `tag-${Date.now()}`, slug, name: trimmed };
      state.tags.push(tag);
      return ok(clone(tag), 201);
    },
    deleteErsTag: async (id) => {
      if (!state.tags.some((tag) => tag.id === id)) return fail(404, 'Tag not found.');
      state.tags = state.tags.filter((tag) => tag.id !== id);
      state.ersDevices.forEach((device) => { device.tags = device.tags.filter((tag) => tag.id !== id); });
      return ok({ deleted: true });
    },
    getDashboard: async () => ok(clone(state.dashboard)),
    updateDashboard: async (layoutVersion: number, doc: any) => {
      if (layoutVersion !== state.dashboard.layout_version) return fail(409, 'dashboard version conflict');
      state.dashboard = { ...state.dashboard, layout_version: layoutVersion + 1, doc };
      return ok(clone(state.dashboard));
    },
    getWidgetCatalog: async () => ok([]),
    getWeather: async () => ok({ city: 'Budapest', current: { temp_c: 22, hi_c: 24, lo_c: 16, desc: 'Partly cloudy', icon: 'cloud_sun' }, daily: [{ hour: 15, temp_c: 23, icon: 'sun' }, { hour: 18, temp_c: 21, icon: 'cloud_sun' }, { hour: 21, temp_c: 18, icon: 'cloud' }, { hour: 0, temp_c: 17, icon: 'cloud' }, { hour: 3, temp_c: 16, icon: 'cloud' }, { hour: 6, temp_c: 17, icon: 'sun' }], weekly: [{ day: 'Today', temp_c: 24, icon: 'cloud_sun' }, { day: 'Tomorrow', temp_c: 23, icon: 'sun' }, { day: 'Wednesday', temp_c: 21, icon: 'rain' }, { day: 'Thursday', temp_c: 22, icon: 'cloud_sun' }, { day: 'Friday', temp_c: 24, icon: 'sun' }, { day: 'Saturday', temp_c: 25, icon: 'sun' }, { day: 'Sunday', temp_c: 22, icon: 'cloud' }] }),
    listStatePoints: async (deviceId: string, params: Record<string, unknown> = {}) => {
      const device = findHdp(deviceId);
      if (!device) return ok({ points: [] });
      const { from, to, limit, order } = params;
      if ((from != null && typeof from !== 'string') || (to != null && typeof to !== 'string')) return fail(400, 'Invalid history range.');
      const start = from ? Date.parse(from) : -Infinity;
      const end = to ? Date.parse(to) : Infinity;
      if (Number.isNaN(start) || Number.isNaN(end)) return fail(400, 'Invalid history range.');
      const now = Date.now();
      const points = Array.from({ length: 169 }, (_, index) => {
        const historyState = clone(device.state);
        if (expanded && typeof historyState.temperature === 'number') {
          const hoursAgo = 168 - index;
          historyState.temperature = Math.round((historyState.temperature + Math.sin(hoursAgo * Math.PI / 12) * 1.4 + (Math.cos(hoursAgo * Math.PI / 36) - 1) * 0.4) * 10) / 10;
        }
        return { ts: new Date(now - (168 - index) * 3600_000).toISOString(), payload: { state: historyState } };
      })
        .filter((point) => { const time = Date.parse(point.ts); return time >= start && time <= end; });
      if (order === 'desc') points.reverse();
      return ok({ points: points.slice(0, typeof limit === 'number' && limit > 0 ? Math.min(limit, 10000) : 10000) });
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
    updateWorkflow: async (id: string, definition: unknown, name?: string) => {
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
      if (name !== undefined) workflow.name = name.trim();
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

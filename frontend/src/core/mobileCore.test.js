import { describe, expect, it, vi } from 'vitest';

import { createHomenaviClient } from './api/createHomenaviClient';
import { stateMatchesCommand } from './commandLifecycle';
import { toMobileAutomation, toMobileGroup, toMobileRooms, formatGroupSummary } from './collectionViewModels';
import { addDashboardWidget, formatFreshness, getMobileDashboardItems, moveMobileWidget, removeDashboardWidget, resizeMobileWidget, smartLayoutMobileDashboard } from './dashboardMobileModel';
import { buildDenseLayout } from '../components/Home/Dashboard/dashboardLayoutModel';
import { buildPowerCommand, formatDeviceSummary, summarizeDevices, toMobileDevice } from './deviceViewModel';
import { interpretBootstrap, interpretMobileValidation, normalizeServerUrl } from './serverConnection';

const light = (id, on, extra = {}) => ({
  id: `zigbee/${id}`,
  hdpId: `zigbee/${id}`,
  ersId: `ers-${id}`,
  name: `Light ${id}`,
  room_id: 'living',
  roomName: 'Living room',
  online: true,
  icon: 'bulb',
  state: { on, brightness: 120, temperature: 21.5 },
  capabilities: [
    { id: 'on', property: 'on', kind: 'binary', value_type: 'boolean', access: { write: true } },
    { id: 'brightness', property: 'brightness', kind: 'numeric', value_type: 'number', access: { write: true }, range: { min: 0, max: 254 } },
  ],
  inputs: [{ id: 'on', type: 'toggle', property: 'on' }, { id: 'brightness', type: 'slider', property: 'brightness', range: { min: 0, max: 254 } }],
  meta: { map: { favorite_fields: ['brightness'] } },
  ...extra,
});

describe('server connection', () => {
  it('normalizes safe server addresses', () => {
    expect(normalizeServerUrl('https://home.example.com/')).toEqual({ ok: true, url: 'https://home.example.com' });
    expect(normalizeServerUrl('home.example.com').ok).toBe(false);
    expect(normalizeServerUrl('https://user:pass@home.example.com').ok).toBe(false);
    expect(normalizeServerUrl('http://home.local:8080').ok).toBe(false);
    expect(normalizeServerUrl('http://home.local:8080', { allowHttp: true }).url).toBe('http://home.local:8080');
    expect(normalizeServerUrl('http://192.168.1.4:8080', { allowHttp: true }).ok).toBe(true);
    expect(normalizeServerUrl('http://[fd00::1]:8080', { allowHttp: true }).ok).toBe(true);
    expect(normalizeServerUrl('http://10.example.com', { allowHttp: true }).ok).toBe(false);
    expect(normalizeServerUrl('http://example.com', { allowHttp: true }).ok).toBe(false);
  });

  it('accepts compatible bootstrap data and rejects mismatched servers', () => {
    const payload = {
      schema: 'homenavi.mobile.bootstrap.v1',
      server: { id: 'install-1', name: 'Home', api_version: '1', min_mobile_app_version: '1.0.0' },
      origin: { canonical_url: 'https://home.example.com' },
      auth: { password: { enabled: true }, google: { enabled: true } },
    };
    expect(interpretBootstrap(payload, 'https://home.example.com').profile).toMatchObject({ id: 'install-1', auth: { google: true } });
    expect(interpretBootstrap(payload, 'https://other.example.com').code).toBe('origin-mismatch');
    expect(interpretBootstrap(payload, 'https://home.example.com', { discoveredServerId: 'other' }).code).toBe('server-mismatch');
    expect(interpretBootstrap({ ...payload, server: { ...payload.server, min_mobile_app_version: '2.0.0' } }, 'https://home.example.com').code).toBe('app-update-required');
    expect(interpretBootstrap({ ...payload, auth: { mobile_session_mode: 'unsupported' } }, 'https://home.example.com').code).toBe('unsupported-session');
  });

  it('requires a compatible validation response for the same installation', () => {
    const value = { schema: 'homenavi.mobile.validation.v1', ok: true, server_id: 'install-1', compatible: true };
    expect(interpretMobileValidation(value, 'install-1')).toEqual({ ok: true });
    expect(interpretMobileValidation({ ...value, server_id: 'other' }, 'install-1').code).toBe('server-mismatch');
    expect(interpretMobileValidation({ ...value, ok: false }, 'install-1').code).toBe('not-ready');
    expect(interpretMobileValidation({ ...value, compatible: false }, 'install-1').code).toBe('unsupported-version');
    expect(interpretMobileValidation({ ok: true }, 'install-1').code).toBe('invalid-validation');
  });

  it('rejects mobile metadata redirected to another origin', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200, url: 'https://other.example.com/api/mobile/bootstrap', text: async () => '{}' });
    const client = createHomenaviClient({ baseUrl: 'https://home.example.com', fetchImpl });
    expect(await client.getBootstrap()).toMatchObject({ success: false, error: 'The server redirected to a different origin.' });
    expect(await client.validateServer()).toMatchObject({ success: false, error: 'The server redirected to a different origin.' });
  });
});

describe('device and collection models', () => {
  it('uses real state, favorites and capability-driven commands', () => {
    const device = toMobileDevice(light('a', true));
    expect(device.power).toBe('on');
    expect(device.favoriteFields[0]).toMatchObject({ key: 'brightness', displayValue: '120' });
    expect(buildPowerCommand(light('a', true), false)).toEqual({ state: { on: false } });
    expect(formatDeviceSummary(summarizeDevices([light('a', true), light('b', false), light('c', false, { online: false })]))).toBe('1 on · 1 unavailable');
  });

  it('uses only configured favorites and valid saved map positions', () => {
    const device = toMobileDevice(light('a', true, {
      state: { on: true, brightness: 120, temperature: 22, humidity: 45 },
      meta: { map: { x: 120, y: 80, favorite_fields: ['humidity', 'temperature', 'brightness'] } },
    }));
    expect(device.favoriteFields.map((field) => field.key)).toEqual(['humidity', 'temperature']);
    expect(device.mapPosition).toEqual({ x: 120, y: 80 });
    expect(toMobileDevice(light('b', true, { meta: { map: { x: null, y: 80 } } })).mapPosition).toBeNull();
    expect(toMobileDevice(light('c', true, { meta: {} })).favoriteFields).toEqual([]);
  });

  it('does not count unavailable group members as off', () => {
    const group = toMobileGroup({ id: 'g', name: 'Lights', devices: [light('a', true), light('b', false), light('c', false, { online: false })] });
    expect(group.aggregatePower).toBe('mixed');
    expect(formatGroupSummary(group)).toBe('1 of 2 on · 1 unavailable');
  });

  it('derives room summaries only from available data', () => {
    const [room] = toMobileRooms([{ id: 'living', name: 'Living room', meta: { map: { points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] } } }], [light('a', true), light('b', false)]);
    expect(room.geometry).toHaveLength(3);
    expect(room.lightsOn).toBe(1);
    expect(room.temperature).toMatchObject({ value: 21.5, sourceDeviceId: 'zigbee/a' });
  });

  it('uses the newest available room sensor unless a source is explicitly configured', () => {
    const rooms = [{ id: 'living', name: 'Bedroom', meta: { map: {} } }];
    const devices = [
      light('a', true, { state: { temperature: 19 }, stateUpdatedAt: '2026-01-01T10:00:00Z' }),
      light('b', true, { state: { temperature: 22 }, stateUpdatedAt: '2026-01-01T11:00:00Z' }),
      light('c', true, { state: { temperature: null }, stateUpdatedAt: '2026-01-01T12:00:00Z' }),
    ];
    expect(toMobileRooms(rooms, devices)[0].temperature).toMatchObject({ value: 22, sourceDeviceId: 'zigbee/b' });
    const configured = [{ ...rooms[0], meta: { map: { temperature_device_id: 'ers-a' } } }];
    expect(toMobileRooms(configured, devices)[0].temperature).toMatchObject({ value: 19, sourceDeviceId: 'zigbee/a' });
    expect(toMobileRooms(rooms, [devices[2]])[0].temperature).toBeNull();
  });

  it('uses device names rather than identifiers in automation summaries', () => {
    const workflow = { definition: { nodes: [
      { kind: 'trigger.device_state', data: { key: 'temperature', targets: { ids: ['zigbee/a'] } } },
      { kind: 'action.send_command', data: { command: 'set_state', targets: { ids: ['ers-b'] } } },
    ] } };
    const result = toMobileAutomation(workflow, [], [toMobileDevice(light('a', true)), toMobileDevice(light('b', true))]);
    expect(result.triggerSummaries).toEqual(['When Light a temperature changes']);
    expect(result.actionSummaries).toEqual(['Send set_state to Light b']);
  });

  it('allows manual runs only for enabled workflows with a manual trigger', () => {
    const manual = toMobileAutomation({ id: 'w', name: 'Morning', enabled: true, definition: { nodes: [{ id: 't', kind: 'trigger.manual' }, { id: 'a', kind: 'action.send_command', data: { command: 'set_state', targets: { selector: 'group:lights' } } }] } }, [{ id: 'r', status: 'success', started_at: '2026-12-13T07:00:00Z' }]);
    expect(manual).toMatchObject({ canRunManually: true, triggerSummaries: ['Manual'], actionSummaries: ['Send set_state to lights'], latestRun: { status: 'success' } });
    expect(toMobileAutomation({ ...manual.raw, enabled: false }).canRunManually).toBe(false);
    expect(toMobileAutomation({ enabled: true, definition: { nodes: [{ kind: 'trigger.schedule', data: { cron: '0 30 6 * * *' } }] } })).toMatchObject({ canRunManually: false, triggerSummaries: ['Every day at 06:30'] });
  });
});

describe('mobile dashboard model', () => {
  const dashboard = {
    layout_version: 3,
    doc: {
      items: [{ instance_id: 'weather', widget_type: 'homenavi.weather' }, { instance_id: 'devices', widget_type: 'homenavi.device.multi' }],
      layouts_by_cols: { 4: [{ i: 'weather', x: 0, y: 0, w: 2, h: 5 }, { i: 'devices', x: 2, y: 0, w: 1, h: 4 }], 1: [{ i: 'weather', x: 0, y: 0, w: 1, h: 5 }, { i: 'devices', x: 0, y: 5, w: 1, h: 4 }] },
    },
  };

  it('reorders only the one-column layout and preserves desktop layout', () => {
    const doc = moveMobileWidget(dashboard, 'devices', -1);
    expect(getMobileDashboardItems({ doc }).map((item) => item.instanceId)).toEqual(['devices', 'weather']);
    expect(doc.layouts_by_cols['4']).toEqual(dashboard.doc.layouts_by_cols[4].map((item) => expect.objectContaining(item)));
  });

  it('adds and removes widget instances across layouts', () => {
    const added = addDashboardWidget(dashboard, { id: 'homenavi.map', default_height: 5, preferred_span_by_cols: { 4: 2 } }, 'map-1');
    expect(added.items.at(-1)).toMatchObject({ instance_id: 'map-1', widget_type: 'homenavi.map' });
    expect(added.layouts_by_cols['4'].at(-1)).toMatchObject({ i: 'map-1', w: 2, y: 5 });
    expect(removeDashboardWidget({ doc: added }, 'map-1').items).toHaveLength(2);
  });

  it('resizes only the active column layout and retains other placements', () => {
    const wide = { ...dashboard, doc: { ...dashboard.doc, items: [...dashboard.doc.items, { instance_id: 'hidden', widget_type: 'homenavi.map', enabled: false }], layouts_by_cols: { ...dashboard.doc.layouts_by_cols, 2: [{ i: 'weather', x: 0, y: 0, w: 1, h: 5 }, { i: 'devices', x: 1, y: 0, w: 1, h: 4 }, { i: 'hidden', x: 0, y: 10, w: 1, h: 3 }] } } };
    const resized = resizeMobileWidget(wide, 'weather', 'w', 1, '2');
    expect(resized.layouts_by_cols['2'][0]).toMatchObject({ i: 'weather', w: 2, h: 5 });
    expect(resized.layouts_by_cols['2'][1]).toMatchObject({ i: 'devices', x: 0, y: 5 });
    expect(resized.layouts_by_cols['2'][2]).toMatchObject({ i: 'hidden', x: 0, y: 10, w: 1, h: 3 });
    expect(resized.layouts_by_cols['1']).toEqual(wide.doc.layouts_by_cols[1].map((item) => expect.objectContaining(item)));
    const taller = resizeMobileWidget({ doc: resized }, 'weather', 'h', 1, '2');
    expect(taller.layouts_by_cols['2'][0].h).toBe(6);
  });

  it('resizes a fitted compact widget from its displayed height and preserves the explicit choice', () => {
    const compact = { doc: { items: [{ instance_id: 'device', widget_type: 'homenavi.device' }], layouts_by_cols: { 1: [{ i: 'device', x: 0, y: 0, w: 1, h: 10 }] } } };
    const updated = resizeMobileWidget(compact, 'device', 'h', 1, '1', 3);
    expect(updated.layouts_by_cols['1'][0]).toMatchObject({ h: 4, mobile_height_explicit: true });
    expect(getMobileDashboardItems({ doc: updated }, '1')[0]).toMatchObject({ height: 4, explicitHeight: true });
    expect(compact.doc.layouts_by_cols[1][0].h).toBe(10);
  });

  it('uses the web smart layout including optional sizing without changing other modes', () => {
    const source = [{ i: 'weather', x: 0, y: 0, w: 1, h: 8 }, { i: 'devices', x: 1, y: 0, w: 1, h: 2 }];
    const wide = { doc: { ...dashboard.doc, layouts_by_cols: { ...dashboard.doc.layouts_by_cols, 2: source } } };
    const catalog = [{ id: 'homenavi.weather', default_height: 5, preferred_span_by_cols: { 2: 2 } }, { id: 'homenavi.device.multi', default_height: 4, preferred_span_by_cols: { 2: 1 } }];
    const defaults = smartLayoutMobileDashboard(wide, catalog, '2');
    expect(defaults.layouts_by_cols['2'].map(({ w, h }) => [w, h])).toEqual([[1, 8], [1, 2]]);
    const options = { reorganize: true, growWidths: false, shrinkWidths: false, growHeights: true, shrinkHeights: true };
    const result = smartLayoutMobileDashboard(wide, catalog, '2', options);
    const expected = buildDenseLayout({ sourceLayout: source, instanceIds: ['weather', 'devices'], columnMode: '2', widgetTypeByInstanceId: new Map([['weather', 'homenavi.weather'], ['devices', 'homenavi.device.multi']]), preferredWidthForType: (type) => type === 'homenavi.weather' ? 2 : 1, defaultHeightByInstanceId: new Map([['weather', 5], ['devices', 4]]), resizeWidths: false, resizeHeights: false, ...options });
    expect(result.layouts_by_cols['2']).toEqual(expected);
    expect(result.layouts_by_cols['1']).toEqual(wide.doc.layouts_by_cols[1].map((item) => expect.objectContaining(item)));
  });

  it('exposes smart-layout coordinates rather than flattening masonry positions', () => {
    const layout = [{ i: 'weather', x: 0, y: 0, w: 1, h: 6 }, { i: 'devices', x: 1, y: 2, w: 1, h: 4 }];
    expect(getMobileDashboardItems({ doc: { ...dashboard.doc, layouts_by_cols: { 2: layout } } }, '2')).toEqual([
      expect.objectContaining({ instanceId: 'weather', x: 0, y: 0 }),
      expect.objectContaining({ instanceId: 'devices', x: 1, y: 2 }),
    ]);
  });

  it('formats real freshness and unknown timestamps', () => {
    expect(formatFreshness(Date.UTC(2026, 0, 1, 0, 0), Date.UTC(2026, 0, 1, 0, 5))).toBe('Updated 5 min ago');
    expect(formatFreshness(null)).toBe('Last update unknown');
  });
});

describe('shared API client and commands', () => {
  it('sends profile photos as multipart without forcing a JSON content type', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const client = createHomenaviClient({ baseUrl: 'https://home.example.com', fetchImpl });
    const form = new FormData();
    form.append('file', new Blob(['image-data'], { type: 'image/png' }), 'profile.png');
    await client.uploadProfilePicture(form);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://home.example.com/api/auth/profile/upload');
    expect(fetchImpl.mock.calls[0][1].body).toBe(form);
    expect(fetchImpl.mock.calls[0][1].headers['Content-Type']).toBeUndefined();
    expect(fetchImpl.mock.calls[0][1].credentials).toBe('include');
    const request = new Request(fetchImpl.mock.calls[0][0], fetchImpl.mock.calls[0][1]);
    expect(request.headers.get('content-type')).toMatch(/^multipart\/form-data; boundary=/);
    const uploaded = (await request.formData()).get('file');
    expect(uploaded.name).toBe('profile.png');
    expect(uploaded.type).toBe('image/png');
    expect(await uploaded.text()).toBe('image-data');
  });

  it('surfaces forbidden account actions without treating them as session revocation', async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ error: 'not permitted' }), { status: 403 }));
    const onUnauthorized = vi.fn();
    const client = createHomenaviClient({ baseUrl: 'https://home.example.com', fetchImpl, onUnauthorized });
    await expect(client.uploadProfilePicture(new FormData())).resolves.toMatchObject({ success: false, error: 'not permitted' });
    await expect(client.setUserRole('user', 'resident')).resolves.toMatchObject({ success: false, error: 'not permitted' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('encodes user IDs and sends the directory paging and management requests', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const client = createHomenaviClient({ baseUrl: 'https://home.example.com', fetchImpl });
    await client.listUsers({ q: 'Jamie Example', page: 2, pageSize: 20 });
    await client.setUserRole('user/1', 'resident');
    await client.setUserLockout('user/1', true);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      'https://home.example.com/api/auth/users?q=Jamie%20Example&page=2&page_size=20',
      'https://home.example.com/api/auth/users/user%2F1',
      'https://home.example.com/api/auth/users/user%2F1/lockout',
    ]);
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual({ role: 'resident' });
    expect(JSON.parse(fetchImpl.mock.calls[2][1].body)).toEqual({ lock: true });
  });

  it('does not retry rejected account verification codes or treat them as expired sessions', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'invalid code' }), { status: 401 }));
    const onUnauthorized = vi.fn();
    const client = createHomenaviClient({ baseUrl: 'https://home.example.com', fetchImpl, onUnauthorized });
    await expect(client.verifyTwoFactor('123456', 'totp')).resolves.toMatchObject({ success: false, error: 'invalid code' });
    await client.confirmEmailVerification('user', '123456');
    await client.disableTwoFactor('123456');
    await client.changePassword('old', 'new', '123456');
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      'https://home.example.com/api/auth/2fa/verify',
      'https://home.example.com/api/auth/email/verify/confirm',
      'https://home.example.com/api/auth/2fa/disable',
      'https://home.example.com/api/auth/password/change',
    ]);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('updates device tags with encoded registry identifiers', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const client = createHomenaviClient({ baseUrl: 'https://home.example.com', fetchImpl });
    await client.setErsDeviceTags('device/1', ['tag-1']);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://home.example.com/api/ers/devices/device%2F1/tags');
    expect(fetchImpl.mock.calls[0][1].method).toBe('PUT');
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ tag_ids: ['tag-1'] });
  });

  it('uses the device hub catch-all route for maintenance and confirmed removal', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const client = createHomenaviClient({ baseUrl: 'https://home.example.com', fetchImpl });
    await client.reconfigureDevice('zigbee/test', { mode: 'interview' });
    await client.setDeviceIcon('zigbee/test', 'light');
    await client.deleteDevice('zigbee/test', true);
    expect(fetchImpl.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      ['https://home.example.com/api/hdp/devices/zigbee/test/reconfigure', 'POST'],
      ['https://home.example.com/api/hdp/devices/zigbee/test', 'PATCH'],
      ['https://home.example.com/api/hdp/devices/zigbee/test?force=1', 'DELETE'],
    ]);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ mode: 'interview' });
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual({ icon: 'light' });
  });

  it('sends the backend recovery-code flag only for recovery login', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const client = createHomenaviClient({ baseUrl: 'https://home.example.com', fetchImpl });
    await client.loginFinish('user', '123456');
    await client.loginFinish('user', 'abcdefgh12345678', true);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ user_id: 'user', code: '123456' });
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual({ user_id: 'user', code: 'abcdefgh12345678', recovery_code: true });
  });

  it('uses native cookie credentials and refreshes once after unauthorized responses', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'expired' }), { status: 401 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('[]', { status: 200 }));
    const client = createHomenaviClient({ baseUrl: 'https://home.example.com/', fetchImpl });
    await expect(client.listDevices()).resolves.toMatchObject({ success: true, data: [] });
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual(['https://home.example.com/api/hdp/devices', 'https://home.example.com/api/auth/refresh', 'https://home.example.com/api/hdp/devices']);
    expect(fetchImpl.mock.calls[0][1]).toMatchObject({ credentials: 'include' });
  });

  it('distinguishes a refresh timeout from a definitive authorization failure', async () => {
    const unauthorized = vi.fn();
    const timeout = Object.assign(new Error('timeout'), { name: 'AbortError' });
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockRejectedValueOnce(timeout);
    const client = createHomenaviClient({ baseUrl: 'https://home.example.com', fetchImpl, onUnauthorized: unauthorized });
    await expect(client.getMe()).resolves.toMatchObject({ status: 0, networkError: true, timedOut: true });
    expect(unauthorized).not.toHaveBeenCalled();

    fetchImpl.mockResolvedValueOnce(new Response('{}', { status: 401 })).mockResolvedValueOnce(new Response('{}', { status: 403 }));
    await expect(client.getMe()).resolves.toMatchObject({ status: 403 });
    expect(unauthorized).toHaveBeenCalledTimes(1);
  });

  it('confirms commands from resulting state', () => {
    expect(stateMatchesCommand({ state: { state: 'ON', brightness: 100 } }, { state: { on: true, brightness: 100 } })).toBe(true);
    expect(stateMatchesCommand({ state: { on: false } }, { state: { on: true } })).toBe(false);
  });

  it('uses the ERS map editing endpoints and payloads', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const client = createHomenaviClient({ baseUrl: 'https://home.example.com', fetchImpl });
    await client.createErsRoom({ name: 'Office', meta: { map: { points: [] } } });
    await client.patchErsRoom('room/id', { meta: { map: { points: [] } } });
    await client.patchErsDevice('device/id', { room_id: 'room', meta: { map: { x: 1, y: 2 } } });
    expect(fetchImpl.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      ['https://home.example.com/api/ers/rooms', 'POST'],
      ['https://home.example.com/api/ers/rooms/room%2Fid', 'PATCH'],
      ['https://home.example.com/api/ers/devices/device%2Fid', 'PATCH'],
    ]);
  });
});

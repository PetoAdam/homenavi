import { describe, expect, it } from 'vitest';

import { createHomenaviClient } from './api/createHomenaviClient';
import { interpretBootstrap, interpretMobileValidation, normalizeServerUrl } from './serverConnection';
import { buildInventoryView } from './inventoryModel';
import { toMobileDevice } from './deviceViewModel';
import { toMobileRooms } from './collectionViewModels';

const baseUrl = process.env.HOMENAVI_TEST_URL;
const email = process.env.HOMENAVI_TEST_EMAIL;
const password = process.env.HOMENAVI_TEST_PASSWORD;

function cookieFetch() {
  const cookies = new Map();
  const fetchWithCookies = async (url, options) => {
    const headers = { ...options.headers };
    if (cookies.size) headers.Cookie = [...cookies].map(([key, value]) => `${key}=${value}`).join('; ');
    const response = await fetch(url, { ...options, headers });
    for (const header of response.headers.getSetCookie()) {
      const [pair, ...attributes] = header.split(';');
      const index = pair.indexOf('=');
      const key = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (attributes.some((attribute) => /^\s*max-age=0\s*$/i.test(attribute)) || !value) cookies.delete(key);
      else cookies.set(key, value);
    }
    return response;
  };
  return { cookies, fetchWithCookies };
}

describe.skipIf(!process.env.HOMENAVI_PUBLIC_TEST_URL || !email || !password)('read-only mobile data against a deployed server', () => {
  it('loads room temperatures and device history without changing home data', async () => {
    const normalized = normalizeServerUrl(process.env.HOMENAVI_PUBLIC_TEST_URL);
    expect(normalized.ok).toBe(true);
    const { cookies, fetchWithCookies } = cookieFetch();
    const client = createHomenaviClient({ baseUrl: normalized.url, fetchImpl: fetchWithCookies });
    try {
      const login = await client.loginStart(email, password);
      expect(login.success, login.error).toBe(true);
      expect(login.data['2fa_required']).not.toBe(true);
      const [devices, registry, groups, rooms] = await Promise.all([client.listDevices(), client.listErsDevices(), client.listErsGroups(), client.listErsRooms()]);
      for (const result of [devices, registry, groups, rooms]) expect(result.success, result.error).toBe(true);
      const inventory = buildInventoryView({ ersDevices: registry.data, ersGroups: groups.data, rooms: rooms.data, realtimeDevices: devices.data });
      const mappedRooms = toMobileRooms(rooms.data, inventory.devices);
      if (process.env.HOMENAVI_EXPECT_TEMPERATURE_ROOM) {
        const room = mappedRooms.find((entry) => entry.name.toLowerCase().includes(process.env.HOMENAVI_EXPECT_TEMPERATURE_ROOM.toLowerCase()));
        expect(room?.temperature?.value).toEqual(expect.any(Number));
      }
      const multipleSensors = mappedRooms.filter((room) => !room.raw?.meta?.map?.temperature_device_id && !room.raw?.meta?.temperature_device_id && room.devices.filter((device) => device.availability !== 'unavailable' && device.raw?.state?.temperature != null && Number.isFinite(Number(device.raw.state.temperature))).length > 1);
      if (process.env.HOMENAVI_EXPECT_MULTIPLE_SENSORS === 'true') expect(multipleSensors.length).toBeGreaterThan(0);
      for (const room of multipleSensors) expect(room.temperature?.value).toEqual(expect.any(Number));
      const historyDevice = inventory.devices.find((device) => device.hdpId);
      if (historyDevice) {
        const to = new Date();
        const from = new Date(to.getTime() - 86400000);
        const history = await client.listStatePoints(historyDevice.hdpId, { from: from.toISOString(), to: to.toISOString(), limit: 50, order: 'desc' });
        expect(history.success, history.error).toBe(true);
        expect(Array.isArray(history.data?.points)).toBe(true);
      }
    } finally {
      if (cookies.has('auth_token')) expect((await client.logout()).success).toBe(true);
    }
  });
});

describe.skipIf(!process.env.HOMENAVI_PUBLIC_TEST_URL)('mobile client against a deployed HomeNavi backend', () => {
  it('validates the public server and rejects an unauthenticated session', async () => {
    const normalized = normalizeServerUrl(process.env.HOMENAVI_PUBLIC_TEST_URL);
    expect(normalized.ok).toBe(true);
    const client = createHomenaviClient({ baseUrl: normalized.url });
    const bootstrap = await client.getBootstrap();
    expect(bootstrap.success, bootstrap.error).toBe(true);
    const parsed = interpretBootstrap(bootstrap.data, normalized.url);
    expect(parsed.ok, parsed.error).toBe(true);
    const validation = await client.validateServer();
    expect(validation.success, validation.error).toBe(true);
    expect(interpretMobileValidation(validation.data, parsed.profile.id)).toEqual({ ok: true });
    expect((await client.getMe()).status).toBe(401);
    if (parsed.profile.auth.google) {
      const params = new URLSearchParams({ redirect_uri: 'homenavi://auth/callback', code_challenge_method: 'S256', code_challenge: 'a'.repeat(43) });
      const start = await fetch(`${normalized.url}/api/auth/oauth/google/mobile/start?${params}`, { redirect: 'manual' });
      expect(start.status).toBe(307);
      const destination = new URL(start.headers.get('location'));
      expect(destination.origin).toBe('https://accounts.google.com');
      expect(destination.searchParams.get('state')).toBeTruthy();
      expect((await client.exchangeGoogleMobileCode({ code: 'invalid-test-code', code_verifier: 'v'.repeat(64), redirect_uri: 'homenavi://auth/callback' })).status).toBe(400);
    }
  });
});

describe.skipIf(!baseUrl || !email || !password)('mobile client against an isolated HomeNavi backend', () => {
  it('validates the server and signs in, refreshes and signs out using session cookies', async () => {
    expect(process.env.HOMENAVI_TEST_ALLOW_MUTATIONS).toBe('isolated');
    expect(['localhost', '127.0.0.1', '[::1]']).toContain(new URL(baseUrl).hostname);
    const { cookies, fetchWithCookies } = cookieFetch();
    const normalized = normalizeServerUrl(baseUrl, { allowHttp: true });
    expect(normalized.ok).toBe(true);
    const client = createHomenaviClient({ baseUrl: normalized.url, fetchImpl: fetchWithCookies });
    const bootstrap = await client.getBootstrap();
    expect(bootstrap.success).toBe(true);
    const parsed = interpretBootstrap(bootstrap.data, normalized.url);
    expect(parsed.ok).toBe(true);
    const googleEnabled = process.env.HOMENAVI_TEST_GOOGLE_ENABLED === 'true';
    expect(parsed.profile.auth.google).toBe(googleEnabled);
    const google = await fetch(`${normalized.url}/api/auth/oauth/google/mobile/start?redirect_uri=homenavi%3A%2F%2Fauth%2Fcallback&code_challenge_method=S256&code_challenge=${'a'.repeat(43)}`, { redirect: 'manual' });
    if (googleEnabled) {
      expect(google.status).toBe(307);
      const location = new URL(google.headers.get('location'));
      expect(location.origin).toBe('https://accounts.google.com');
      expect(location.searchParams.get('state')).toBeTruthy();
      expect(location.searchParams.get('redirect_uri')).toBe('https://example.test/api/auth/oauth/google/callback');
      const invalidExchange = await client.exchangeGoogleMobileCode({ code: 'invalid-test-code', code_verifier: 'v'.repeat(64), redirect_uri: 'homenavi://auth/callback' });
      expect(invalidExchange.status).toBe(400);
    } else expect(google.status).toBe(404);
    const validation = await client.validateServer();
    expect(validation.success).toBe(true);
    expect(interpretMobileValidation(validation.data, parsed.profile.id)).toEqual({ ok: true });
    expect((await client.getMe()).status).toBe(401);
    const login = await client.loginStart(email, password);
    expect(login.success).toBe(true);
    expect(login.data['2fa_required']).not.toBe(true);
    expect(cookies.has('auth_token')).toBe(true);
    expect(cookies.has('homenavi_refresh_token')).toBe(true);
    expect((await client.getMe()).data.role).toBe('admin');
    const dashboard = await client.getDashboard();
    expect(dashboard.success).toBe(true);
    expect(Number.isInteger(dashboard.data.layout_version)).toBe(true);
    expect(dashboard.data.doc).toBeTruthy();
    const [devices, registry, groups, rooms, tags, catalog, workflows] = await Promise.all([
      client.listDevices(), client.listErsDevices(), client.listErsGroups(),
      client.listErsRooms(), client.listErsTags(), client.getWidgetCatalog(), client.listWorkflows(),
    ]);
    for (const [name, result] of Object.entries({ devices, registry, groups, rooms, tags })) {
      expect(result.success, `${name}: HTTP ${result.status}`).toBe(true);
      expect(Array.isArray(result.data), name).toBe(true);
    }
    if (catalog.success) expect(Array.isArray(catalog.data)).toBe(true);
    else expect(catalog.status).toBe(503);
    expect(workflows.success).toBe(true);
    expect(Array.isArray(workflows.data.workflows)).toBe(true);
    const name = `Mobile integration ${Date.now()}`;
    const created = await client.createErsRoom({ name, meta: { map: { points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }] } } });
    expect(created.success).toBe(true);
    expect((await client.listErsRooms()).data).toEqual(expect.arrayContaining([expect.objectContaining({ id: created.data.id, name })]));
    const device = await client.createErsDevice({ name: `${name} device` });
    expect(device.success).toBe(true);
    expect((await client.patchErsDevice(device.data.id, { room_id: created.data.id, meta: { map: { x: 10, y: 20 } } })).success).toBe(true);
    const group = await client.createErsGroup({ name: `${name} group`, device_ids: [device.data.id] }, crypto.randomUUID());
    expect(group.success).toBe(true);
    const [savedDevices, savedGroups, savedRooms] = await Promise.all([client.listErsDevices(), client.listErsGroups(), client.listErsRooms()]);
    const inventory = buildInventoryView({ ersDevices: savedDevices.data, ersGroups: savedGroups.data, rooms: savedRooms.data, realtimeDevices: devices.data });
    const mappedDevice = inventory.devices.map(toMobileDevice).find((item) => item.ersId === device.data.id);
    expect(mappedDevice).toMatchObject({ name: `${name} device`, roomId: created.data.id, mapPosition: { x: 10, y: 20 } });
    expect(toMobileRooms(savedRooms.data, inventory.devices).find((room) => room.id === created.data.id).geometry).toHaveLength(3);
    expect((await client.refreshSession()).success).toBe(true);
    expect((await client.getMe()).data.role).toBe('admin');
    expect((await client.logout()).success).toBe(true);
    expect((await client.getMe()).status).toBe(401);
  });
});

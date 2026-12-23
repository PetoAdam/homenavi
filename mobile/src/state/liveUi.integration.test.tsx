/// <reference types="node" />
import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { randomUUID } from 'node:crypto';
import { request } from 'node:https';
import { useState } from 'react';
import NodeWebSocket from 'ws';
import { AppState, Pressable, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import AuthFlow from '@/app/(auth)/index';
import HomeScreen from '@/app/(tabs)/index';
import DevicesScreen from '@/app/(tabs)/devices';
import MapScreen from '@/app/(tabs)/map';
import AutomationsScreen from '@/app/(tabs)/automations';
import MoreScreen from '@/app/(tabs)/more';
import { ToastProvider } from '@/components/ui/Toast';
import { HomeDataProvider, useHomeData } from '@/state/HomeDataProvider';
import { SessionProvider, useSession } from '@/state/SessionProvider';

jest.mock('expo-router', () => ({
  router: { setParams: jest.fn(), navigate: jest.fn() },
  useLocalSearchParams: () => ({}),
  useIsFocused: () => true,
}));
jest.mock('@/lib/offlineAccess', () => ({
  readOfflineMarker: async () => null,
  readOfflineStorageEnabled: async () => false,
  clearOfflineAccess: async () => {},
  enableOfflineAccess: jest.fn(),
  openOfflineAccess: jest.fn(),
  openOnlineAccess: jest.fn(),
  writeOfflineStorageEnabled: jest.fn(),
}));

const server = process.env.HOMENAVI_PUBLIC_TEST_URL;
const email = process.env.HOMENAVI_TEST_EMAIL;
const password = process.env.HOMENAVI_TEST_PASSWORD;
const syntheticExternal = `mobile-test-${randomUUID()}`;
const syntheticDeviceId = `mock/${syntheticExternal}`;

function Screens() {
  const [page, setPage] = useState('Home');
  const data = useHomeData();
  const { signOut } = useSession();
  const synthetic = data.devices.find((device) => device.hdpId === syntheticDeviceId);
  return <View>
    <Text testID="live-loading">{String(data.loading)}</Text>
    <Text testID="live-domain-errors">{Object.keys(data.domainErrors).join(',')}</Text>
    <Text testID="live-dashboard">{String(Boolean(data.dashboard))}</Text>
    <Text testID="live-mock-present">{String(data.rawDevices.some((device) => device.hdpId === syntheticDeviceId))}</Text>
    <Text testID="live-mock-command">{synthetic ? data.commands[synthetic.key]?.status || 'idle' : 'missing'}</Text>
    <Pressable accessibilityLabel="Test mock command" onPress={() => { if (synthetic) void data.sendDeviceCommand(synthetic, { state: { on: true } }); }} />
    {['Home', 'Devices', 'Map', 'Automations', 'More'].map((name) => <Pressable key={name} accessibilityLabel={`Test ${name}`} onPress={() => setPage(name)} />)}
    <Pressable accessibilityLabel="Test sign out" onPress={() => { void signOut(); }} />
    {page === 'Home' ? <HomeScreen /> : page === 'Devices' ? <DevicesScreen /> : page === 'Map' ? <MapScreen /> : page === 'Automations' ? <AutomationsScreen /> : <MoreScreen />}
  </View>;
}

function Gate() {
  const session = useSession();
  if (session.status !== 'ready') return <AuthFlow />;
  return <HomeDataProvider key={`${session.profile?.id}:${session.user?.id}`}><ToastProvider><Screens /></ToastProvider></HomeDataProvider>;
}

(server && email && password ? test : test.skip)('signs in and renders live home screens with optional synthetic MQTT events', async () => {
  const origin = new URL(server || '');
  expect(origin.protocol).toBe('https:');
  const originalFetch = globalThis.fetch;
  const cookies = new Map<string, string>();
  const authWrites = new Set(['/api/auth/login/start', '/api/auth/refresh', '/api/auth/logout']);
  const syntheticEnabled = process.env.HOMENAVI_TEST_ALLOW_SYNTHETIC === 'mock-device-only';
  let syntheticCreated = false;
  const blocked: string[] = [];
  const appStateDescriptor = Object.getOwnPropertyDescriptor(AppState, 'currentState');
  if (!appStateDescriptor) throw new Error('App state mock is unavailable.');
  const socketDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket');
  if (!socketDescriptor) throw new Error('WebSocket mock is unavailable.');
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  class AuthenticatedSocket extends NodeWebSocket {
    constructor(address: string, protocols?: string | string[]) {
      const target = new URL(address);
      if (target.protocol !== 'wss:' || target.host !== origin.host) throw new Error('Live test blocked a cross-origin socket.');
      super(address, protocols, { headers: { Cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join('; ') } });
    }
  }
  Object.defineProperty(globalThis, 'WebSocket', { configurable: true, value: AuthenticatedSocket });
  jest.requireMock<{ __store: Map<string, string> }>('expo-secure-store').__store.clear();
  globalThis.fetch = async (input, init) => new Promise<Response>((resolve, reject) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input.toString() : input.url);
    const method = init?.method || 'GET';
    let syntheticCreate = false;
    if (syntheticEnabled && method === 'POST' && url.pathname === '/api/hdp/devices' && typeof init?.body === 'string') {
      try {
        const body = JSON.parse(init.body);
        syntheticCreate = body.protocol === 'mock' && body.external_id === syntheticExternal;
      } catch { syntheticCreate = false; }
    }
    const syntheticDelete = syntheticEnabled && method === 'DELETE' && url.pathname === `/api/hdp/devices/${syntheticDeviceId}` && url.search === '?force=1';
    const syntheticCommand = syntheticEnabled && syntheticCreated && method === 'POST' && url.pathname === `/api/hdp/devices/${syntheticDeviceId}/commands`;
    if (url.origin !== origin.origin || (method !== 'GET' && !(method === 'POST' && authWrites.has(url.pathname)) && !syntheticCreate && !syntheticDelete && !syntheticCommand)) {
      blocked.push(`${method} ${url.pathname}`);
      reject(new Error('Live test blocked a non-read-only request.'));
      return;
    }
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => { headers[key] = value; });
    if (cookies.size) headers.Cookie = [...cookies].map(([key, value]) => `${key}=${value}`).join('; ');
    const req = request(url, { method, headers, signal: init?.signal || undefined }, (response) => {
      const chunks: Buffer[] = [];
      for (const header of response.headers['set-cookie'] || []) {
        const [pair, ...attributes] = header.split(';');
        const index = pair.indexOf('=');
        const key = pair.slice(0, index);
        const value = pair.slice(index + 1);
        if (!value || attributes.some((attribute) => /^\s*max-age=0\s*$/i.test(attribute))) cookies.delete(key);
        else cookies.set(key, value);
      }
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => {
        const status = response.statusCode || 0;
        resolve({ status, ok: status >= 200 && status < 300, url: url.toString(), text: async () => Buffer.concat(chunks).toString('utf8') } as Response);
      });
    });
    req.on('error', reject);
    if (typeof init?.body === 'string') req.write(init.body);
    req.end();
  });
  let mounted: Awaited<ReturnType<typeof render>> | undefined;
  try {
    mounted = await render(<GestureHandlerRootView><SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}><SessionProvider><Gate /></SessionProvider></SafeAreaProvider></GestureHandlerRootView>);
    await fireEvent.changeText(await screen.findByLabelText('Server address'), server || '');
    await fireEvent.press(screen.getByText('Continue'));
    await fireEvent.press(await screen.findByText('Use this server', {}, { timeout: 15000 }));
    await fireEvent.changeText(await screen.findByLabelText('Email', {}, { timeout: 15000 }), email || '');
    await fireEvent.changeText(screen.getByLabelText('Password'), password || '');
    await fireEvent.press(screen.getByText('Sign in'));
    await waitFor(() => expect(screen.getByTestId('live-loading')).toHaveTextContent('false'), { timeout: 30000 });
    expect(screen.getByTestId('live-domain-errors').props.children).toBe('');
    expect(screen.getByTestId('live-dashboard')).toHaveTextContent('true');
    await fireEvent.press(screen.getByLabelText('Test Devices'));
    if (syntheticEnabled) {
      expect(AppState.currentState).toBe('active');
      const create = await globalThis.fetch(`${origin.origin}/api/hdp/devices`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ protocol: 'mock', external_id: syntheticExternal, type: 'light', manufacturer: 'Mock', model: 'Mobile test' }) });
      expect(create.status).toBe(201);
      syntheticCreated = true;
      const item = JSON.parse(await create.text());
      expect(item.device_id).toBe(syntheticDeviceId);
      await waitFor(() => expect(screen.getByTestId('live-mock-present')).toHaveTextContent('true'), { timeout: 15000 });
      await fireEvent.press(screen.getByLabelText('Test mock command'));
      await waitFor(() => expect(screen.getByTestId('live-mock-command')).toHaveTextContent('failed'), { timeout: 15000 });
      const remove = await globalThis.fetch(`${origin.origin}/api/hdp/devices/${syntheticDeviceId}?force=1`, { method: 'DELETE' });
      expect(remove.status).toBe(204);
      syntheticCreated = false;
      await waitFor(() => expect(screen.getByTestId('live-mock-present')).toHaveTextContent('false'), { timeout: 15000 });
    }
    await fireEvent.changeText(screen.getByLabelText('Search devices'), 'no-such-device-42');
    expect(screen.getByDisplayValue('no-such-device-42')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Search devices'), '');
    await fireEvent.press(screen.getByLabelText('Test Map'));
    expect(screen.getByText('Choose a room to see and control its devices.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Test Automations'));
    await fireEvent.changeText(screen.getByLabelText('Search automations'), 'no-such-automation-42');
    expect(screen.getByDisplayValue('no-such-automation-42')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Test More'));
    expect(screen.getByText('Offline home')).toBeTruthy();
    expect(blocked).toEqual([]);
    await fireEvent.press(screen.getByLabelText('Test sign out'));
    expect(await screen.findByText('Welcome back', {}, { timeout: 15000 })).toBeTruthy();
    await waitFor(() => {
      expect(cookies.has('auth_token')).toBe(false);
      expect(cookies.has('homenavi_refresh_token')).toBe(false);
    }, { timeout: 15000 });
  } finally {
    await mounted?.unmount();
    try {
      if (syntheticCreated) {
        const response = await globalThis.fetch(`${origin.origin}/api/hdp/devices/${syntheticDeviceId}?force=1`, { method: 'DELETE' });
        if (response.status !== 204 && response.status !== 404) throw new Error(`Synthetic device cleanup failed (HTTP ${response.status}).`);
      }
      if (cookies.has('auth_token')) {
        const response = await globalThis.fetch(`${origin.origin}/api/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        if (!response.ok) throw new Error(`Live test session cleanup failed (HTTP ${response.status}).`);
      }
    } finally {
      globalThis.fetch = originalFetch;
      Object.defineProperty(AppState, 'currentState', appStateDescriptor);
      Object.defineProperty(globalThis, 'WebSocket', socketDescriptor);
    }
  }
}, 90000);

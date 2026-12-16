/// <reference types="node" />
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { request } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { HomeDataProvider, useHomeData } from './HomeDataProvider';
import { SessionProvider, useSession } from './SessionProvider';

const server = process.env.HOMENAVI_TEST_URL;
const email = process.env.HOMENAVI_TEST_EMAIL;
const password = process.env.HOMENAVI_TEST_PASSWORD;

jest.mock('@/lib/offlineAccess', () => ({
  readOfflineMarker: async () => null,
  readOfflineStorageEnabled: async () => false,
  clearOfflineAccess: async () => {},
  enableOfflineAccess: jest.fn(),
  openOfflineAccess: jest.fn(),
  openOnlineAccess: jest.fn(),
  writeOfflineStorageEnabled: jest.fn(),
}));

function Probe() {
  const session = useSession();
  const home = useHomeData();
  const [validationError, setValidationError] = useState('');
  return <View>
    <Text testID="status">{session.status}</Text>
    <Text testID="error">{session.error}</Text>
    <Text testID="validation-error">{validationError}</Text>
    <Text testID="home">{JSON.stringify({ loading: home.loading, rooms: home.rooms.map((room) => ({ name: room.name, points: room.geometry.length })), devices: home.devices.map((device) => device.name), groups: home.groups.map((group) => group.name), dashboard: Boolean(home.dashboard), errors: home.domainErrors })}</Text>
    <Pressable accessibilityLabel="Validate server" onPress={() => {
      void session.validateServer(server || '').then((result) => {
        if (result.ok && result.profile) return session.confirmServer(result.profile);
        setValidationError(result.error || 'Validation failed');
      });
    }} />
    <Pressable accessibilityLabel="Sign in" onPress={() => { void session.signIn(email || '', password || ''); }} />
    <Pressable accessibilityLabel="Sign out" onPress={() => { void session.signOut(); }} />
  </View>;
}

function ScopedProbe() {
  const { profile, user } = useSession();
  return <HomeDataProvider key={`${profile?.id}:${user?.id}`}><Probe /></HomeDataProvider>;
}

(process.env.HOMENAVI_PUBLIC_TEST_URL ? describe : describe.skip)('mobile session against a deployed HomeNavi server', () => {
  test('validates the server and reaches sign-in without changing home data', async () => {
    const url = process.env.HOMENAVI_PUBLIC_TEST_URL || '';
    expect(new URL(url).protocol).toBe('https:');
    const nativeFetch = globalThis.fetch;
    jest.requireMock<{ __store: Map<string, string> }>('expo-secure-store').__store.clear();
    globalThis.fetch = async (input, init) => new Promise<Response>((resolve, reject) => {
      const target = typeof input === 'string' || input instanceof URL ? input.toString() : input.url;
      const headers: Record<string, string> = {};
      new Headers(init?.headers).forEach((value, key) => { headers[key] = value; });
      const req = httpsRequest(target, { method: init?.method, headers, signal: init?.signal || undefined }, (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('error', reject);
        response.on('end', () => {
          const status = response.statusCode || 0;
          resolve({ status, ok: status >= 200 && status < 300, url: target, text: async () => Buffer.concat(chunks).toString('utf8') } as Response);
        });
      });
      req.on('error', reject);
      if (typeof init?.body === 'string') req.write(init.body);
      req.end();
    });
    try {
      function PublicProbe() {
        const session = useSession();
        const [validationError, setValidationError] = useState('');
        return <View>
          <Text testID="public-status">{session.status}</Text>
          <Text testID="public-error">{session.error}</Text>
          <Text testID="public-validation-error">{validationError}</Text>
          <Pressable accessibilityLabel="Connect to deployed server" onPress={() => {
            void session.validateServer(url).then((result) => {
              if (!result.ok || !result.profile) { setValidationError(result.error || 'Validation failed'); return; }
              return session.confirmServer(result.profile);
            }).catch((error: unknown) => setValidationError(error instanceof Error ? error.message : 'Connection failed'));
          }} />
        </View>;
      }
      await render(<SessionProvider><PublicProbe /></SessionProvider>);
      await waitFor(() => expect(screen.getByTestId('public-status')).toHaveTextContent('needs-server'));
      await fireEvent.press(screen.getByLabelText('Connect to deployed server'));
      await waitFor(() => expect(screen.getByTestId('public-status')).toHaveTextContent('needs-login'), { timeout: 15000 });
      expect(screen.getByTestId('public-validation-error').props.children).toBe('');
    } finally { globalThis.fetch = nativeFetch; }
  });
});

(server && email && password ? describe : describe.skip)('mobile session against isolated HomeNavi services', () => {
  beforeEach(() => {
    jest.requireMock<{ __store: Map<string, string> }>('expo-secure-store').__store.clear();
  });

  test('validates, signs in, loads real home data and signs out', async () => {
    expect(process.env.HOMENAVI_TEST_ALLOW_MUTATIONS).toBe('isolated');
    expect(['localhost', '127.0.0.1', '[::1]']).toContain(new URL(server || '').hostname);
    const nativeFetch = globalThis.fetch;
    const cookies = new Map<string, string>();
    globalThis.fetch = async (input, init) => new Promise<Response>((resolve, reject) => {
      const url = typeof input === 'string' || input instanceof URL ? input : input.url;
      const headers: Record<string, string> = {};
      new Headers(init?.headers).forEach((value, key) => { headers[key] = value; });
      if (cookies.size) headers.Cookie = [...cookies].map(([key, value]) => `${key}=${value}`).join('; ');
      const req = request(url, { method: init?.method, headers }, (response) => {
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
          resolve({ status, ok: status >= 200 && status < 300, text: async () => Buffer.concat(chunks).toString('utf8') } as Response);
        });
      });
      req.on('error', reject);
      if (typeof init?.body === 'string') req.write(init.body);
      req.end();
    });
    try {
      await render(<SessionProvider><ScopedProbe /></SessionProvider>);
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('needs-server'));
      await fireEvent.press(screen.getByLabelText('Validate server'));
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('needs-login'));
      await fireEvent.press(screen.getByLabelText('Sign in'));
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'));
      await waitFor(() => {
        const home = JSON.parse(screen.getByTestId('home').props.children);
        expect(home.loading).toBe(false);
        expect(home.dashboard).toBe(true);
        expect(home.rooms.some((room: { name: string; points: number }) => room.name.startsWith('Mobile integration ') && room.points === 3)).toBe(true);
        expect(home.devices.some((name: string) => name.startsWith('Mobile integration '))).toBe(true);
        expect(home.groups.some((name: string) => name.startsWith('Mobile integration '))).toBe(true);
        expect(home.errors).toEqual({});
      });
      await fireEvent.press(screen.getByLabelText('Sign out'));
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('needs-login'));
    } finally { globalThis.fetch = nativeFetch; }
  });
});

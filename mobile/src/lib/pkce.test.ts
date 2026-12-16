import { expect, jest, test } from '@jest/globals';

import { createPkcePair, parseGoogleCallback } from './pkce';

jest.mock('expo-crypto', () => ({
  getRandomBytes: () => Uint8Array.from({ length: 48 }, (_, index) => index * 5),
  digestStringAsync: async () => '////',
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { BASE64: 'base64' },
}));

test('accepts only a single code or error on the HomeNavi callback', () => {
  expect(parseGoogleCallback('homenavi://auth/callback?code=abc')).toEqual({ code: 'abc', error: '' });
  expect(parseGoogleCallback('homenavi://auth/callback?error=account_locked&reason=admin_lock')).toEqual({ code: '', error: 'account_locked' });
  for (const url of [
    'https://auth/callback?code=abc',
    'homenavi://other/callback?code=abc',
    'homenavi://auth/other?code=abc',
    'homenavi://auth/callback?code=a&code=b',
    'homenavi://auth/callback?code=a&error=cancelled',
    'homenavi://auth/callback?code=a#fragment',
    'homenavi://auth/callback',
  ]) expect(parseGoogleCallback(url)).toBeNull();
});

test('parses the callback without relying on native URL support for custom schemes', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'URL');
  if (!descriptor) throw new Error('URL implementation unavailable.');
  Object.defineProperty(globalThis, 'URL', { configurable: true, writable: true, value: jest.fn(() => { throw new Error('Custom schemes unsupported'); }) });
  try {
    expect(parseGoogleCallback('homenavi://auth/callback?code=a%2Bb')).toEqual({ code: 'a+b', error: '' });
    expect(parseGoogleCallback('homenavi://auth/callback?code=a&code=b')).toBeNull();
  } finally { Object.defineProperty(globalThis, 'URL', descriptor); }
});

test('creates a PKCE verifier without requiring browser base64 globals', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'btoa');
  Object.defineProperty(globalThis, 'btoa', { configurable: true, value: undefined });
  try {
    const pair = await createPkcePair();
    expect(pair.verifier).toBe(Buffer.from(Uint8Array.from({ length: 48 }, (_, index) => index * 5)).toString('base64url'));
    expect(pair.challenge).toBe('____');
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'btoa', descriptor);
    else Reflect.deleteProperty(globalThis, 'btoa');
  }
});

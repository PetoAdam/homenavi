import * as Crypto from 'expo-crypto';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

const BASE64URL = /[+/=]/g;

function toBase64Url(value: string) {
  return value.replace(BASE64URL, (char) => (char === '+' ? '-' : char === '/' ? '_' : ''));
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return toBase64Url(globalThis.btoa(binary));
}

export async function createPkcePair() {
  const verifier = bytesToBase64Url(Crypto.getRandomBytes(48));
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 });
  return { verifier, challenge: toBase64Url(digest) };
}

export function createIdempotencyKey() {
  return Crypto.randomUUID();
}

export function supportsMobileGoogleSignIn() {
  return Platform.OS !== 'web' && !Constants.expoGoConfig;
}

export function parseGoogleCallback(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'homenavi:' || url.hostname !== 'auth' || url.pathname !== '/callback' || url.username || url.password || url.port || url.hash) return null;
  const codes = url.searchParams.getAll('code');
  const errors = url.searchParams.getAll('error');
  if (codes.length > 1 || errors.length > 1 || (codes.length && errors.length) || (!codes[0] && !errors[0])) return null;
  return { code: codes[0] || '', error: errors[0] || '' };
}

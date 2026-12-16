import * as Crypto from 'expo-crypto';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

const BASE64URL = /[+/=]/g;

function toBase64Url(value: string) {
  return value.replace(BASE64URL, (char) => (char === '+' ? '-' : char === '/' ? '_' : ''));
}

function bytesToBase64Url(bytes: Uint8Array) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let encoded = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index], second = bytes[index + 1], third = bytes[index + 2];
    encoded += alphabet[first >> 2];
    encoded += alphabet[((first & 3) << 4) | ((second ?? 0) >> 4)];
    if (second !== undefined) encoded += alphabet[((second & 15) << 2) | ((third ?? 0) >> 6)];
    if (third !== undefined) encoded += alphabet[third & 63];
  }
  return encoded;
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
  const match = /^homenavi:\/\/auth\/callback\?([^#]*)$/i.exec(value);
  if (!match) return null;
  try {
    const params = new URLSearchParams(match[1]);
    const codes = params.getAll('code');
    const errors = params.getAll('error');
    if (codes.length > 1 || errors.length > 1 || (codes.length && errors.length) || (!codes[0] && !errors[0])) return null;
    return { code: codes[0] || '', error: errors[0] || '' };
  } catch {
    return null;
  }
}

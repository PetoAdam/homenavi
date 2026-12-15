import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export type ServerProfile = {
  id: string;
  displayName: string;
  baseUrl: string;
  version?: string;
  lastConnectedAt?: string;
  authMode: string;
  demo?: boolean;
  auth: {
    password: boolean;
    passwordReset: boolean;
    google: boolean;
    twoFactorMethods: string[];
  };
  features: Record<string, boolean>;
};

const SERVER_PROFILE_KEY = 'homenavi.serverProfile.v1';
const LOCAL_SIGN_OUT_KEY = 'homenavi.localSignedOut.v1';
let signOutQueue: Promise<void> = Promise.resolve();

// Server profiles are not credentials; session cookies remain in the native cookie store.
async function getItem(key: string) {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(key) ?? null;
  return SecureStore.getItemAsync(key);
}

async function setItem(key: string, value: string) {
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteItem(key: string) {
  if (Platform.OS === 'web') {
    globalThis.localStorage?.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function loadServerProfile(): Promise<ServerProfile | null> {
  try {
    const raw = await getItem(SERVER_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.id && parsed?.baseUrl ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveServerProfile(profile: ServerProfile) {
  await setItem(SERVER_PROFILE_KEY, JSON.stringify(profile));
}

export async function clearServerProfile() {
  await deleteItem(SERVER_PROFILE_KEY);
}

export async function wasLocallySignedOut() {
  await signOutQueue;
  return (await getItem(LOCAL_SIGN_OUT_KEY)) === '1';
}

export function setLocallySignedOut(value: boolean) {
  const task = signOutQueue.then(async () => {
    if (value) await setItem(LOCAL_SIGN_OUT_KEY, '1');
    else await deleteItem(LOCAL_SIGN_OUT_KEY);
  });
  signOutQueue = task.then(() => undefined, () => undefined);
  return task;
}

import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getNetworkStateAsync } from 'expo-network';
import { AppState, Platform } from 'react-native';

import { createDemoClient, DEMO_SERVER_URL, HomenaviClient } from '@/demo/demoClient';
import { createPkcePair, parseGoogleCallback, supportsMobileGoogleSignIn } from '@/lib/pkce';
import { clearServerProfile, loadServerProfile, saveServerProfile, ServerProfile, setLocallySignedOut, wasLocallySignedOut } from '@/lib/serverProfileStore';
import { createHomenaviClient, describeConnectionFailure, interpretBootstrap, interpretMobileValidation, normalizeServerUrl } from '@/shared/core';
import { clearOfflineAccess, enableOfflineAccess, readOfflineMarker, openOfflineAccess, openOnlineAccess, readOfflineStorageEnabled, writeOfflineStorageEnabled } from '@/lib/offlineAccess';
import { sanitizeOfflineDomain } from '@/lib/offlineSanitize';
import { isSnapshotCurrent, MAX_CACHE_DATA_AGE_MS, type CacheMarker, type OfflineCache } from '@/lib/offlineCacheTypes';

WebBrowser.maybeCompleteAuthSession();

export const MOBILE_REDIRECT_URI = 'homenavi://auth/callback';

export type SessionStatus = 'booting' | 'needs-server' | 'needs-login' | 'two-factor' | 'ready' | 'offline-ready' | 'forbidden' | 'unreachable';

export type SessionUser = {
  id: string;
  first_name?: string;
  last_name?: string;
  user_name?: string;
  email?: string;
  role?: string;
  email_confirmed?: boolean;
  two_factor_enabled?: boolean;
  two_factor_type?: string;
  profile_picture_url?: string;
};

type ActionResult = { ok: boolean; error?: string };

type SessionContextValue = {
  status: SessionStatus;
  profile: ServerProfile | null;
  client: HomenaviClient | null;
  user: SessionUser | null;
  error: string;
  pendingTwoFactorType: string;
  offlineCache: OfflineCache | null;
  offlineCacheEnabled: boolean;
  offlineStorageEnabled: boolean | null;
  offlineCacheError: string;
  offlineAvailable: boolean;
  offlineCacheBusy: boolean;
  prepareOfflineCache: () => Promise<ActionResult>;
  clearOfflineCache: () => Promise<ActionResult>;
  setOfflineStorageEnabled: (enabled: boolean) => Promise<ActionResult>;
  viewOffline: () => Promise<ActionResult>;
  defaultServerUrl: string;
  validateServer: (input: string, discoveredServerId?: string) => Promise<ActionResult & { profile?: ServerProfile }>;
  confirmServer: (profile: ServerProfile) => Promise<void>;
  connectDemoServer: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<ActionResult>;
  finishTwoFactor: (code: string) => Promise<ActionResult>;
  signInWithGoogle: () => Promise<ActionResult>;
  requestPasswordReset: (email: string) => Promise<ActionResult>;
  refreshUser: () => Promise<ActionResult>;
  retry: () => Promise<void>;
  signOut: () => Promise<boolean>;
  changeServer: () => Promise<void>;
  cancelTwoFactor: () => void;
  markUnauthorized: (result?: unknown) => void;
  getSessionEpoch: () => number;
};

const SessionContext = createContext<SessionContextValue | null>(null);
const appVersion = Constants.expoConfig?.version || '1.0.0';

function createClientForProfile(profile: ServerProfile, onUnauthorized: (result?: unknown) => void): HomenaviClient {
  if (profile.demo) return createDemoClient();
  return createHomenaviClient({ baseUrl: profile.baseUrl, onUnauthorized });
}

function hasHomeAccess(user: SessionUser | null) {
  return user?.role === 'resident' || user?.role === 'admin';
}

function lockoutMessage(result: any) {
  if (result?.status === 423) return result?.data?.reason === 'admin_lock' ? 'This account is locked by an administrator.' : 'This account is temporarily locked. Try again later.';
  if (result?.status === 401) return 'Email or password is incorrect.';
  return result?.error || 'Sign-in failed.';
}

function googleErrorMessage(code: string) {
  switch (code) {
  case 'oauth_cancelled':
    return 'Google sign-in was cancelled.';
  case 'account_locked':
    return 'This account is locked.';
  case 'email_conflict':
    return 'This email is linked to a different Google account.';
  default:
    return 'Google sign-in failed. Try again.';
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('booting');
  const [profile, setProfile] = useState<ServerProfile | null>(null);
  const [client, setClient] = useState<HomenaviClient | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [error, setError] = useState('');
  const [pendingTwoFactor, setPendingTwoFactor] = useState<{ userId: string; type: string } | null>(null);
  const clientRef = useRef<HomenaviClient | null>(null);
  const profileRef = useRef<ServerProfile | null>(null);
  const cacheRef = useRef<OfflineCache | null>(null);
  const markerRef = useRef<CacheMarker | null>(null);
  const epochRef = useRef(0);
  const cacheEpochRef = useRef(0);
  const clientGenerationRef = useRef(0);
  const securityCleanupRef = useRef(false);
  const revalidatingRef = useRef(false);
  const autoEnableAttemptRef = useRef('');
  const autoViewAttemptRef = useRef('');
  const [offlineCache, setOfflineCache] = useState<OfflineCache | null>(null);
  const [offlineCacheEnabled, setOfflineCacheEnabled] = useState(false);
  const [offlineStorageEnabled, setOfflineStorageEnabledState] = useState<boolean | null>(null);
  const [offlineCacheError, setOfflineCacheError] = useState('');
  const [offlineAvailable, setOfflineAvailable] = useState(false);
  const [offlineCacheBusy, setOfflineCacheBusy] = useState(false);
  const getSessionEpoch = useCallback(() => epochRef.current, []);

  const markUnauthorized = useCallback((result?: unknown) => {
    const forbidden = !!result && typeof result === 'object' && 'status' in result && result.status === 403;
    epochRef.current += 1;
    cacheEpochRef.current += 1;
    clientGenerationRef.current += 1;
    securityCleanupRef.current = true;
    clientRef.current = null;
    setClient(null);
    const old = cacheRef.current;
    const marker = markerRef.current;
    old?.revoke();
    cacheRef.current = null;
    markerRef.current = null;
    setOfflineCache(null);
    setOfflineCacheEnabled(false);
    setOfflineStorageEnabledState(null);
    setOfflineAvailable(false);
    setUser(null);
    setStatus(forbidden ? 'forbidden' : 'needs-login');
    setError(forbidden ? 'Your account no longer has access.' : 'Your session expired. Sign in again.');
    void Promise.allSettled([setLocallySignedOut(true), clearOfflineAccess(old, marker || old?.identity)]).then((results) => {
      if (results.some((entry) => entry.status === 'rejected')) {
        setOfflineCacheError('Offline data could not be cleared. Retry sign-out before closing the app.');
        setError('Local authorization cleanup failed. Retry sign-out before closing the app.');
      }
    }).finally(() => { securityCleanupRef.current = false; });
  }, []);

  const activateProfile = useCallback((nextProfile: ServerProfile) => {
    const generation = ++clientGenerationRef.current;
    const epoch = epochRef.current;
    const nextClient = createClientForProfile(nextProfile, (result) => {
      if (generation === clientGenerationRef.current && epoch === epochRef.current) markUnauthorized(result);
    });
    clientRef.current = nextClient;
    profileRef.current = nextProfile;
    setProfile(nextProfile);
    setClient(nextClient);
    return nextClient;
  }, [markUnauthorized]);

  const loadUser = useCallback(async (activeClient: HomenaviClient, preserveOffline = false) => {
    const epoch = epochRef.current;
    const cacheEpoch = cacheEpochRef.current;
    const result = await activeClient.getMe();
    if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return false;
    if (result.success) {
      const nextUser = result.data as SessionUser;
      if (!nextUser?.id || !hasHomeAccess(nextUser)) {
        markUnauthorized({ status: 403 });
        return false;
      }
      setUser(nextUser);
      setError('');
      setOfflineAvailable(false);
      const currentProfile = profileRef.current;
      let storageEnabled = false;
      if (Platform.OS !== 'web' && currentProfile && !currentProfile.demo) {
        try { storageEnabled = await readOfflineStorageEnabled(currentProfile.id, nextUser.id); }
        catch (reason) {
          if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return false;
          const cache = cacheRef.current;
          cache?.revoke();
          cacheRef.current = null;
          setOfflineCache(null);
          void cache?.close().catch(() => setOfflineCacheError('Offline storage could not be closed.'));
          setOfflineStorageEnabledState(null);
          setOfflineCacheError(reason instanceof Error ? reason.message : 'Offline storage preference could not be read.');
          setStatus('ready');
          return true;
        }
      }
      if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return false;
      setOfflineStorageEnabledState(storageEnabled);
      let marker = markerRef.current;
      if (!storageEnabled && marker && marker.serverId === currentProfile?.id && marker.userId === nextUser.id) {
        setOfflineCache(null);
        setOfflineCacheEnabled(false);
        try {
          await clearOfflineAccess(cacheRef.current, marker);
          if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return false;
          marker = null;
          markerRef.current = null;
          cacheRef.current = null;
          setOfflineCache(null);
          setOfflineCacheEnabled(false);
        } catch (reason) {
          setOfflineCacheError(reason instanceof Error ? reason.message : 'Offline data could not be cleared.');
        }
      }
      if (storageEnabled && marker?.state === 'active' && marker.serverId === currentProfile?.id && marker.userId === nextUser.id && (nextUser.role === 'resident' || nextUser.role === 'admin')) {
        const role = nextUser.role;
        if (cacheRef.current) {
          const cache = cacheRef.current;
          const now = Date.now();
          void cache.updateVerifiedAt(now, role).then(() => cache.pruneBefore(now - MAX_CACHE_DATA_AGE_MS)).catch((reason) => { if (epoch === epochRef.current && cacheEpoch === cacheEpochRef.current) setOfflineCacheError(reason instanceof Error ? reason.message : 'Offline storage could not be updated.'); });
        } else {
          void openOnlineAccess(marker, role).then(async (cache) => {
            if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) { cache.revoke(); await cache.close(); return; }
            cacheRef.current = cache;
            setOfflineCache(cache);
            setOfflineCacheError('');
          }).catch((reason) => { if (epoch === epochRef.current && cacheEpoch === cacheEpochRef.current) setOfflineCacheError(reason instanceof Error ? reason.message : 'Offline storage could not be opened.'); });
        }
      } else if (marker && (marker.serverId !== profileRef.current?.id || marker.userId !== nextUser.id)) {
        try {
          await clearOfflineAccess(cacheRef.current, marker);
          if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return false;
          markerRef.current = null;
          setOfflineCacheEnabled(false);
          cacheRef.current = null;
          setOfflineCache(null);
        } catch (reason) {
          setOfflineCacheError(reason instanceof Error ? reason.message : 'Previous offline data could not be cleared.');
        }
      }
      if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return false;
      setStatus('ready');
      return true;
    }
    if (result.status === 401) {
      markUnauthorized(result);
      return false;
    }
    if (result.status === 403) {
      markUnauthorized(result);
      return false;
    }
    let disconnected = false;
    try { const network = await getNetworkStateAsync(); disconnected = network.isConnected === false || network.isInternetReachable === false; } catch { disconnected = false; }
    if (epoch !== epochRef.current) return false;
    setError(describeConnectionFailure(result));
    if (!preserveOffline) {
      setOfflineAvailable(Boolean(markerRef.current?.state === 'active' && (result.timedOut || (result.networkError && disconnected))));
      setStatus('unreachable');
    }
    return false;
  }, [markUnauthorized]);

  const boot = useCallback(async (preserveOffline = false) => {
    const epoch = epochRef.current;
    const cacheEpoch = cacheEpochRef.current;
    const stored = await loadServerProfile();
    if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return;
    if (!stored) {
      const cache = cacheRef.current;
      cache?.revoke();
      cacheRef.current = null;
      setOfflineCache(null);
      setUser(null);
      void cache?.close().catch(() => setOfflineCacheError('Offline storage could not be closed.'));
      setStatus('needs-server');
      return;
    }
    let marker: CacheMarker | null = null;
    try { marker = await readOfflineMarker(); }
    catch (reason) {
      if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return;
      setOfflineCacheError(reason instanceof Error ? reason.message : 'Offline cache settings could not be read.');
      if (preserveOffline) {
        const cache = cacheRef.current;
        cache?.revoke();
        cacheRef.current = null;
        setOfflineCache(null);
        setUser(null);
        setOfflineAvailable(false);
        setStatus('unreachable');
        void cache?.close().catch(() => setOfflineCacheError('Offline storage could not be closed.'));
        return;
      }
    }
    if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return;
    if (marker?.state === 'revoked') {
      try { await clearOfflineAccess(cacheRef.current, marker); cacheRef.current = null; setOfflineCache(null); marker = null; }
      catch (reason) { setOfflineCacheError(reason instanceof Error ? reason.message : 'Offline data cleanup is incomplete.'); }
      if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return;
    }
    if (marker?.state === 'active' && marker.serverId === stored.id && !stored.demo) {
      try {
        const enabled = await readOfflineStorageEnabled(marker.serverId, marker.userId);
        if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return;
        setOfflineStorageEnabledState(enabled);
        if (!enabled) {
          await clearOfflineAccess(cacheRef.current, marker);
          if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return;
          cacheRef.current = null;
          setOfflineCache(null);
          marker = null;
        }
      } catch (reason) {
        if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return;
        setOfflineCacheError(reason instanceof Error ? reason.message : 'Offline storage preference could not be read.');
        marker = null;
      }
      if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return;
    }
    markerRef.current = marker;
    setOfflineCacheEnabled(Boolean(marker && marker.serverId === stored.id));
    const activeClient = activateProfile(stored);
    try {
      const signedOut = await wasLocallySignedOut();
      if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return;
      if (signedOut) {
        const cache = cacheRef.current;
        cache?.revoke();
        cacheRef.current = null;
        setOfflineCache(null);
        setUser(null);
        await clearOfflineAccess(cache, marker || cache?.identity);
        markerRef.current = null;
        setOfflineCacheEnabled(false);
        if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return;
        setStatus('needs-login');
        return;
      }
    } catch { if (epoch === epochRef.current && cacheEpoch === cacheEpochRef.current) { setError('Local sign-out status could not be verified. Sign in again.'); setStatus('needs-login'); } return; }
    if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return;
    if (marker?.state === 'active' && marker.serverId === stored.id && !stored.demo) {
      const bootstrap = await activeClient.getBootstrap();
      if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return;
      if (!bootstrap.success) {
        let disconnected = false;
        try { const network = await getNetworkStateAsync(); disconnected = network.isConnected === false || network.isInternetReachable === false; } catch { disconnected = false; }
        if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) return;
        setError(describeConnectionFailure(bootstrap));
        if (!preserveOffline) {
          setOfflineAvailable(Boolean(bootstrap.timedOut || (bootstrap.networkError && disconnected)));
          setStatus('unreachable');
        }
        return;
      }
      const verified = interpretBootstrap(bootstrap.data, stored.baseUrl, { appVersion, discoveredServerId: stored.id });
      if (!verified.ok) {
        epochRef.current += 1;
        cacheEpochRef.current += 1;
        clientGenerationRef.current += 1;
        setUser(null);
        markerRef.current = null;
        const old = cacheRef.current;
        old?.revoke();
        cacheRef.current = null;
        setOfflineCache(null);
        setOfflineCacheEnabled(false);
        void clearOfflineAccess(old, marker).catch((reason) => setOfflineCacheError(reason instanceof Error ? reason.message : 'Offline data could not be cleared.'));
        setOfflineAvailable(false);
        setError(verified.error || 'Server identity could not be verified.');
        setStatus('unreachable');
        return;
      }
    }
    await loadUser(activeClient, preserveOffline);
  }, [activateProfile, loadUser]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => { if (active) return boot(); });
    return () => { active = false; epochRef.current += 1; const cache = cacheRef.current; cache?.revoke(); void cache?.close().catch(() => console.warn('Offline storage could not be closed.')); };
  }, [boot]);

  useEffect(() => {
    if (status !== 'offline-ready') return undefined;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      if (!cacheRef.current || revalidatingRef.current) return;
      revalidatingRef.current = true;
      void boot(true).catch(() => setOfflineCacheError('Could not reconnect to the server.')).finally(() => { revalidatingRef.current = false; });
    });
    return () => { subscription.remove(); };
  }, [boot, status]);

  const validateServer = useCallback(async (input: string, discoveredServerId = '') => {
    const normalized = normalizeServerUrl(input, { allowHttp: __DEV__ });
    if (!normalized.ok) return { ok: false, error: normalized.error };
    const serverUrl = normalized.url as string;
    const probe = createHomenaviClient({ baseUrl: serverUrl });
    const bootstrap = await probe.getBootstrap();
    if (!bootstrap.success) return { ok: false, error: describeConnectionFailure(bootstrap) };
    const interpreted = interpretBootstrap(bootstrap.data, serverUrl, { appVersion, discoveredServerId });
    if (!interpreted.ok || !interpreted.profile) return { ok: false, error: interpreted.error };
    const validation = await probe.validateServer();
    if (!validation.success) return { ok: false, error: describeConnectionFailure(validation) };
    const readiness = interpretMobileValidation(validation.data, interpreted.profile.id);
    if (!readiness.ok) return { ok: false, error: readiness.error };
    return { ok: true, profile: interpreted.profile as ServerProfile };
  }, []);

  const confirmServer = useCallback(async (nextProfile: ServerProfile) => {
    if (securityCleanupRef.current) throw new Error('Wait for local sign-out cleanup to finish.');
    await saveServerProfile(nextProfile);
    setUser(null);
    setError('');
    const nextClient = activateProfile(nextProfile);
    if (await wasLocallySignedOut()) { setStatus('needs-login'); return; }
    const result = await nextClient.getMe();
    if (result.success) await loadUser(nextClient);
    else if (result.status === 403) setStatus('forbidden');
    else if (result.status === 401) setStatus('needs-login');
    else { setError(describeConnectionFailure(result)); setStatus('unreachable'); }
  }, [activateProfile, loadUser]);

  const connectDemoServer = useCallback(async () => {
    if (securityCleanupRef.current) throw new Error('Wait for local sign-out cleanup to finish.');
    const demoClient = createDemoClient();
    const bootstrap = await demoClient.getBootstrap();
    const interpreted = interpretBootstrap(bootstrap.data, DEMO_SERVER_URL, { appVersion });
    if (!interpreted.ok) return;
    await setLocallySignedOut(false);
    await confirmServer({ ...(interpreted.profile as ServerProfile), demo: true });
  }, [confirmServer]);

  const completeSignIn = useCallback(async () => {
    const activeClient = clientRef.current;
    if (!activeClient) return { ok: false, error: 'Choose a server first.' };
    const epoch = epochRef.current;
    try { await setLocallySignedOut(false); }
    catch { markUnauthorized(); return { ok: false, error: 'Local sign-in status could not be saved.' }; }
    if (epoch !== epochRef.current) return { ok: false, error: 'The session changed while signing in.' };
    const loaded = await loadUser(activeClient);
    if (!loaded) return { ok: false, error: 'Signed in, but your account could not be loaded.' };
    return { ok: true };
  }, [loadUser, markUnauthorized]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (securityCleanupRef.current) return { ok: false, error: 'Wait for local sign-out cleanup to finish.' };
    const activeClient = clientRef.current || (profileRef.current ? activateProfile(profileRef.current) : null);
    if (!activeClient) return { ok: false, error: 'Choose a server first.' };
    const result = await activeClient.loginStart(email.trim(), password);
    if (!result.success) return { ok: false, error: result.networkError ? describeConnectionFailure(result) : lockoutMessage(result) };
    if (result.data?.['2fa_required']) {
      setPendingTwoFactor({ userId: result.data.user_id, type: result.data['2fa_type'] || 'totp' });
      setStatus('two-factor');
      return { ok: true };
    }
    return completeSignIn();
  }, [activateProfile, completeSignIn]);

  const finishTwoFactor = useCallback(async (code: string) => {
    const activeClient = clientRef.current;
    if (!activeClient || !pendingTwoFactor) return { ok: false, error: 'Start sign-in again.' };
    const trimmed = code.trim();
    const result = await activeClient.loginFinish(pendingTwoFactor.userId, trimmed, trimmed.length === 16);
    if (!result.success) return { ok: false, error: result.status === 423 ? lockoutMessage(result) : 'The verification code is not valid.' };
    setPendingTwoFactor(null);
    return completeSignIn();
  }, [completeSignIn, pendingTwoFactor]);

  const signInWithGoogle = useCallback(async () => {
    if (securityCleanupRef.current) return { ok: false, error: 'Wait for local sign-out cleanup to finish.' };
    const activeClient = clientRef.current || (profileRef.current ? activateProfile(profileRef.current) : null);
    if (!activeClient || !profile?.auth.google) return { ok: false, error: 'Google sign-in is not enabled on this server.' };
    if (!supportsMobileGoogleSignIn()) return { ok: false, error: 'Google sign-in requires a HomeNavi development or release build.' };
    const epoch = epochRef.current;
    let pkce: Awaited<ReturnType<typeof createPkcePair>>;
    try { pkce = await createPkcePair(); }
    catch { return { ok: false, error: 'Google sign-in could not be prepared.' }; }
    if (epoch !== epochRef.current || activeClient !== clientRef.current || profileRef.current?.id !== profile.id) return { ok: false, error: 'The session changed during Google sign-in.' };
    const { verifier, challenge } = pkce;
    const params = new URLSearchParams({ redirect_uri: MOBILE_REDIRECT_URI, code_challenge: challenge, code_challenge_method: 'S256' });
    let result: Awaited<ReturnType<typeof WebBrowser.openAuthSessionAsync>>;
    try { result = await WebBrowser.openAuthSessionAsync(`${profile.baseUrl}/api/auth/oauth/google/mobile/start?${params.toString()}`, MOBILE_REDIRECT_URI); }
    catch { return { ok: false, error: 'Google sign-in could not be opened.' }; }
    if (result.type !== 'success') return { ok: false, error: result.type === 'cancel' || result.type === 'dismiss' ? 'Google sign-in was cancelled.' : 'Google sign-in failed.' };
    if (epoch !== epochRef.current || activeClient !== clientRef.current || profileRef.current?.id !== profile.id) return { ok: false, error: 'The session changed during Google sign-in.' };
    const parsed = parseGoogleCallback(result.url);
    if (!parsed) return { ok: false, error: 'Google sign-in returned an invalid callback.' };
    if (!parsed.code) return { ok: false, error: googleErrorMessage(parsed.error) };
    const exchange = await activeClient.exchangeGoogleMobileCode({ code: parsed.code, code_verifier: verifier, redirect_uri: MOBILE_REDIRECT_URI });
    if (epoch !== epochRef.current || activeClient !== clientRef.current || profileRef.current?.id !== profile.id) return { ok: false, error: 'The session changed during Google sign-in.' };
    if (!exchange.success) return { ok: false, error: lockoutMessage(exchange) };
    return completeSignIn();
  }, [activateProfile, completeSignIn, profile]);

  const requestPasswordReset = useCallback(async (email: string) => {
    if (securityCleanupRef.current) return { ok: false, error: 'Wait for local sign-out cleanup to finish.' };
    const activeClient = clientRef.current || (profileRef.current ? activateProfile(profileRef.current) : null);
    if (!activeClient) return { ok: false, error: 'Choose a server first.' };
    const result = await activeClient.requestPasswordReset(email.trim());
    return result.success ? { ok: true } : { ok: false, error: result.error || 'Password reset could not be requested.' };
  }, [activateProfile]);

  const prepareOfflineCache = useCallback(async (): Promise<ActionResult> => {
    if (securityCleanupRef.current || offlineCacheBusy || !offlineStorageEnabled || status !== 'ready' || !profile || profile.demo || !user?.id || !clientRef.current || (user.role !== 'resident' && user.role !== 'admin')) return { ok: false, error: 'Enable offline storage while signed in to a real HomeNavi server.' };
    setOfflineCacheBusy(true);
    setOfflineCacheError('');
    const epoch = epochRef.current;
    const cacheEpoch = cacheEpochRef.current;
    try {
      const bootstrap = await clientRef.current.getBootstrap();
      if (!bootstrap.success) throw new Error(bootstrap.error || 'Server identity could not be verified.');
      const verified = interpretBootstrap(bootstrap.data, profile.baseUrl, { appVersion, discoveredServerId: profile.id });
      if (!verified.ok) throw new Error(verified.error || 'Server identity could not be verified.');
      const me = await clientRef.current.getMe();
      if (!me.success || me.data?.id !== user.id || !hasHomeAccess(me.data)) throw new Error('Your account could not be verified.');
      if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) throw new Error('The session changed while preparing offline storage.');
      let existing = await readOfflineMarker();
      if (existing && (existing.state !== 'active' || existing.serverId !== profile.id || existing.userId !== user.id)) {
        await clearOfflineAccess(null, existing);
        existing = null;
      }
      if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) throw new Error('The session changed while preparing offline storage.');
      const cache = existing ? await openOnlineAccess(existing, me.data.role) : await enableOfflineAccess(profile.id, user.id, me.data.role);
      if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) { await clearOfflineAccess(cache, cache.identity); throw new Error('The session changed while preparing offline storage.'); }
      const marker = await readOfflineMarker();
      if (!marker || marker.state !== 'active' || epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) { await clearOfflineAccess(cache, cache.identity); throw new Error('The session changed while preparing offline storage.'); }
      markerRef.current = marker;
      cacheRef.current = cache;
      setOfflineCache(cache);
      setOfflineCacheEnabled(true);
      return { ok: true };
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Offline storage could not be prepared.';
      if (epoch === epochRef.current && cacheEpoch === cacheEpochRef.current) setOfflineCacheError(message);
      return { ok: false, error: message };
    } finally { setOfflineCacheBusy(false); }
  }, [offlineCacheBusy, offlineStorageEnabled, profile, status, user]);

  useEffect(() => {
    if (Platform.OS === 'web' || status !== 'ready' || !profile || profile.demo || !user?.id || offlineStorageEnabled !== true || offlineCache || offlineCacheEnabled || offlineCacheBusy || markerRef.current) return;
    const attempt = `${epochRef.current}:${cacheEpochRef.current}`;
    if (autoEnableAttemptRef.current === attempt) return;
    autoEnableAttemptRef.current = attempt;
    void prepareOfflineCache();
  }, [prepareOfflineCache, offlineCache, offlineCacheBusy, offlineCacheEnabled, offlineStorageEnabled, profile, status, user?.id]);

  const clearOfflineCache = useCallback(async (): Promise<ActionResult> => {
    if (offlineCacheBusy) return { ok: false, error: 'Offline storage is busy.' };
    const epoch = epochRef.current;
    cacheEpochRef.current += 1;
    const cacheEpoch = cacheEpochRef.current;
    setOfflineCacheBusy(true);
    const cache = cacheRef.current;
    const marker = markerRef.current;
    cache?.revoke();
    cacheRef.current = null;
    markerRef.current = null;
    setOfflineCache(null);
    setOfflineCacheEnabled(false);
    setOfflineAvailable(false);
    if (status === 'offline-ready') { setUser(null); setStatus('unreachable'); setError('Saved data was cleared. Connect to your server to continue.'); }
    try { await clearOfflineAccess(cache, marker || cache?.identity); if (epoch === epochRef.current && cacheEpoch === cacheEpochRef.current) setOfflineCacheError(''); return { ok: true }; }
    catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Offline data could not be cleared.';
      if (epoch === epochRef.current && cacheEpoch === cacheEpochRef.current) {
        if (marker) { markerRef.current = { ...marker, state: 'revoked' }; setOfflineCacheEnabled(true); }
        setOfflineCacheError(message);
      }
      return { ok: false, error: message };
    }
    finally { setOfflineCacheBusy(false); }
  }, [offlineCacheBusy, status]);

  const setOfflineStorageEnabled = useCallback(async (enabled: boolean): Promise<ActionResult> => {
    if (Platform.OS === 'web' || profile?.demo || !profile?.id || !user?.id || offlineCacheBusy || securityCleanupRef.current || !['ready', 'offline-ready'].includes(status)) return { ok: false, error: 'Offline storage settings are unavailable.' };
    const epoch = epochRef.current;
    const scope = { serverId: profile.id, userId: user.id };
    let removedCache: OfflineCache | null = null;
    let removedMarker: CacheMarker | null = null;
    setOfflineCacheBusy(true);
    try {
      if (enabled && offlineStorageEnabled !== true && (cacheRef.current || markerRef.current)) {
        await clearOfflineAccess(cacheRef.current, markerRef.current || scope);
        cacheRef.current = null;
        markerRef.current = null;
        setOfflineCache(null);
        setOfflineCacheEnabled(false);
      }
      if (epoch !== epochRef.current) throw new Error('The session changed while updating offline storage.');
      await writeOfflineStorageEnabled(scope.serverId, scope.userId, enabled);
      if (epoch !== epochRef.current) throw new Error('The session changed while updating offline storage.');
      cacheEpochRef.current += 1;
      setOfflineStorageEnabledState(enabled);
      setOfflineCacheError('');
      if (!enabled) {
        const cache = cacheRef.current;
        const marker = markerRef.current;
        removedCache = cache;
        removedMarker = marker;
        cache?.revoke();
        cacheRef.current = null;
        markerRef.current = null;
        setOfflineCache(null);
        setOfflineCacheEnabled(false);
        setOfflineAvailable(false);
        if (status === 'offline-ready') { setUser(null); setStatus('unreachable'); setError('Offline storage was disabled. Connect to your server to continue.'); }
        await clearOfflineAccess(cache, marker || scope);
      }
      return { ok: true };
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Offline storage setting could not be changed.';
      if (epoch === epochRef.current) {
        if (removedCache) cacheRef.current = removedCache;
        if (removedMarker) markerRef.current = { ...removedMarker, state: 'revoked' };
        setOfflineCacheError(message);
      }
      return { ok: false, error: message };
    } finally { setOfflineCacheBusy(false); }
  }, [offlineCacheBusy, offlineStorageEnabled, profile, status, user]);

  const viewOffline = useCallback(async (): Promise<ActionResult> => {
    const marker = markerRef.current;
    if (!offlineAvailable || !marker || !profile || marker.serverId !== profile.id || offlineCacheBusy) return { ok: false, error: 'No eligible offline home is available.' };
    setOfflineCacheBusy(true);
    const epoch = epochRef.current;
    const cacheEpoch = cacheEpochRef.current;
    let cache: OfflineCache | null = null;
    try {
      cache = await openOfflineAccess(marker);
      const snapshots = await cache.readAll();
      if (!snapshots.some((snapshot) => isSnapshotCurrent(snapshot.savedAt))) throw new Error('No recent saved home data is available. Connect to refresh it.');
      for (const snapshot of snapshots) {
        if (snapshot.savedAt > Date.now()) throw new Error('Saved data has an invalid timestamp.');
        if (!isSnapshotCurrent(snapshot.savedAt)) continue;
        sanitizeOfflineDomain(snapshot.domain, snapshot.data);
      }
      if (epoch !== epochRef.current || cacheEpoch !== cacheEpochRef.current) throw new Error('The session changed while opening offline data.');
      cacheRef.current = cache;
      setOfflineCache(cache);
      setUser({ id: cache.identity.userId, role: 'resident' });
      setClient(null);
      setStatus('offline-ready');
      setOfflineCacheError('');
      return { ok: true };
    } catch (reason) {
      cache?.revoke();
      await cache?.close();
      const message = reason instanceof Error ? reason.message : 'Offline data could not be opened.';
      if (epoch === epochRef.current && cacheEpoch === cacheEpochRef.current) setOfflineCacheError(message);
      return { ok: false, error: message };
    } finally { setOfflineCacheBusy(false); }
  }, [offlineAvailable, offlineCacheBusy, profile]);

  useEffect(() => {
    if (status !== 'unreachable' || !offlineAvailable || offlineCacheBusy) return;
    const attempt = `${epochRef.current}:${cacheEpochRef.current}`;
    if (autoViewAttemptRef.current === attempt) return;
    autoViewAttemptRef.current = attempt;
    void viewOffline();
  }, [offlineAvailable, offlineCacheBusy, status, viewOffline]);

  const signOut = useCallback(async () => {
    if (securityCleanupRef.current) { setError('Wait for local sign-out cleanup to finish.'); return false; }
    securityCleanupRef.current = true;
    epochRef.current += 1;
    cacheEpochRef.current += 1;
    clientGenerationRef.current += 1;
    const activeClient = clientRef.current;
    clientRef.current = null;
    setClient(null);
    const cache = cacheRef.current;
    const marker = markerRef.current;
    cache?.revoke();
    cacheRef.current = null;
    markerRef.current = null;
    setOfflineCache(null);
    setOfflineCacheEnabled(false);
    setOfflineStorageEnabledState(null);
    setOfflineAvailable(false);
    setUser(null);
    setPendingTwoFactor(null);
    setStatus('needs-login');
    const [flag, cleanup, remote] = await Promise.allSettled([
      setLocallySignedOut(true),
      clearOfflineAccess(cache, marker || cache?.identity),
      activeClient?.logout() || Promise.resolve(null),
    ]);
    securityCleanupRef.current = false;
    if (flag.status === 'rejected' || cleanup.status === 'rejected') { setError('Local sign-out cleanup failed. Retry before closing the app.'); return false; }
    else if (remote.status === 'rejected' || (remote.value && !remote.value.success)) setError('Signed out on this device, but the server could not be notified.');
    else setError('');
    return true;
  }, []);

  const changeServer = useCallback(async () => {
    if (!await signOut()) return;
    try { await clearServerProfile(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Server settings could not be cleared.'); return; }
    clientRef.current = null;
    profileRef.current = null;
    setClient(null);
    setProfile(null);
    setUser(null);
    setPendingTwoFactor(null);
    setStatus('needs-server');
  }, [signOut]);

  const refreshUser = useCallback(async (): Promise<ActionResult> => {
    const activeClient = clientRef.current;
    const epoch = epochRef.current;
    if (status !== 'ready' || !activeClient || !user?.id) return { ok: false, error: 'Account details are unavailable offline.' };
    try {
      const result = await activeClient.getMe();
      if (epoch !== epochRef.current || activeClient !== clientRef.current) return { ok: false, error: 'The session changed.' };
      if (!result.success) return { ok: false, error: result.error || 'Could not refresh account details.' };
      const next = result.data as SessionUser;
      if (!next?.id || next.id !== user.id || !hasHomeAccess(next)) {
        markUnauthorized({ status: 403 });
        return { ok: false, error: 'Account access has changed.' };
      }
      setUser(next);
      return { ok: true };
    } catch (reason) {
      return { ok: false, error: reason instanceof Error ? reason.message : 'Could not refresh account details.' };
    }
  }, [markUnauthorized, status, user]);

  const retry = useCallback(async () => {
    if (revalidatingRef.current) return;
    revalidatingRef.current = true;
    try {
      if (status !== 'offline-ready') setStatus('booting');
      await boot(status === 'offline-ready');
    } finally { revalidatingRef.current = false; }
  }, [boot, status]);

  const value = useMemo<SessionContextValue>(() => ({
    status,
    profile,
    client: status === 'ready' ? client : null,
    user,
    error,
    pendingTwoFactorType: pendingTwoFactor?.type || '',
    offlineCache,
    offlineCacheEnabled,
    offlineStorageEnabled,
    offlineCacheError,
    offlineAvailable,
    offlineCacheBusy,
    prepareOfflineCache,
    clearOfflineCache,
    setOfflineStorageEnabled,
    viewOffline,
    defaultServerUrl: String(Constants.expoConfig?.extra?.defaultServerUrl || ''),
    validateServer,
    confirmServer,
    connectDemoServer,
    signIn,
    finishTwoFactor,
    signInWithGoogle,
    requestPasswordReset,
    refreshUser,
    retry,
    signOut,
    changeServer,
    cancelTwoFactor: () => {
      setPendingTwoFactor(null);
      setStatus('needs-login');
    },
    markUnauthorized,
    getSessionEpoch,
  }), [changeServer, clearOfflineCache, setOfflineStorageEnabled, client, confirmServer, prepareOfflineCache, error, finishTwoFactor, getSessionEpoch, markUnauthorized, offlineAvailable, offlineCache, offlineCacheBusy, offlineCacheEnabled, offlineStorageEnabled, offlineCacheError, pendingTwoFactor?.type, profile, requestPasswordReset, refreshUser, retry, signIn, signInWithGoogle, signOut, status, connectDemoServer, user, validateServer, viewOffline]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used within SessionProvider');
  return value;
}

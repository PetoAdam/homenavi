import { addNetworkStateListener, getNetworkStateAsync } from 'expo-network';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { createIdempotencyKey } from '@/lib/pkce';
import { CACHE_DOMAINS, isSnapshotCurrent, type CacheDomain, type CacheSnapshot } from '@/lib/offlineCacheTypes';
import { sanitizeOfflineDomain } from '@/lib/offlineSanitize';
import { useSession } from '@/state/SessionProvider';
import {
  buildInventoryView,
  buildPayloadForInput,
  createCorrelationId,
  formatFreshness,
  hydrateDeviceHubRecords,
  listLocalWidgetCatalog,
  publishDeviceHubDevices,
  stateMatchesCommand,
  toMobileAutomation,
  toMobileDevice,
  toMobileGroup,
  toMobileRooms,
} from '@/shared/core';

const DEVICE_POLL_MS = 5000;
const INVENTORY_REFRESH_MS = 30000;
const COMMAND_CONFIRM_TIMEOUT_MS = 10000;
const DEVICE_CACHE_INTERVAL_MS = 30000;

export type CommandState = { status: 'sending' | 'queued' | 'confirmed' | 'failed' | 'timed-out'; error?: string; payload?: any };

type HomeDataContextValue = {
  loading: boolean;
  refreshing: boolean;
  error: string;
  offline: boolean;
  lastUpdatedAt: number;
  freshness: string;
  cacheTimes: Partial<Record<CacheDomain, number>>;
  cacheSavedAt: number;
  cacheBytes: number;
  missingOfflineDomains: CacheDomain[];
  cacheError: string;
  usingOfflineCache: boolean;
  domainErrors: Partial<Record<CacheDomain, string>>;
  devices: any[];
  rawDevices: any[];
  groups: any[];
  rooms: any[];
  tags: any[];
  automations: any[];
  dashboard: any;
  widgetCatalog: any[];
  integrations: any[];
  commands: Record<string, CommandState>;
  automationRuns: Record<string, string>;
  refresh: () => Promise<void>;
  sendDeviceCommand: (device: any, payload: any) => Promise<boolean>;
  sendGroupPower: (group: any, on: boolean) => Promise<{ ok: number; failed: number }>;
  setAutomationEnabled: (automation: any, enabled: boolean) => Promise<boolean>;
  runAutomation: (automation: any) => Promise<boolean>;
  saveDashboardDoc: (doc: any) => Promise<{ ok: boolean; conflict?: boolean; error?: string }>;
  getWeather: (settings: any) => Promise<any>;
};

const HomeDataContext = createContext<HomeDataContextValue | null>(null);

function list(value: any) {
  return Array.isArray(value) ? value : [];
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function HomeDataProvider({ children }: { children: ReactNode }) {
  const { client, status, markUnauthorized, offlineCache, offlineCacheError, retry, getSessionEpoch } = useSession();
  const [scopeEpoch] = useState(() => getSessionEpoch?.() ?? 0);
  const isCurrentSession = useCallback(() => !getSessionEpoch || getSessionEpoch() === scopeEpoch, [getSessionEpoch, scopeEpoch]);
  const enabled = status === 'ready' && Boolean(client);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [networkOffline, setNetworkOffline] = useState(false);
  const [serverUnreachable, setServerUnreachable] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  const [realtimeDevices, setRealtimeDevices] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any>({ ersDevices: [], ersGroups: [], rooms: [], tags: [] });
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [runsByWorkflow, setRunsByWorkflow] = useState<Record<string, any[]>>({});
  const [dashboard, setDashboard] = useState<any>(null);
  const [remoteCatalog, setRemoteCatalog] = useState<any[]>([]);
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [commands, setCommands] = useState<Record<string, CommandState>>({});
  const [automationRuns, setAutomationRuns] = useState<Record<string, string>>({});
  const [cacheTimes, setCacheTimes] = useState<Partial<Record<CacheDomain, number>>>({});
  const [cacheError, setCacheError] = useState('');
  const [domainErrors, setDomainErrors] = useState<Partial<Record<CacheDomain, string>>>({});
  const [cacheSavedAt, setCacheSavedAt] = useState(0);
  const [cacheBytes, setCacheBytes] = useState(0);
  const recordsRef = useRef(new Map());
  const appActiveRef = useRef(AppState.currentState === 'active');
  const requestsRef = useRef<Partial<Record<CacheDomain, number>>>({});
  const appliedRef = useRef<Partial<Record<CacheDomain, number>>>({});
  const pendingDeviceSnapshot = useRef<CacheSnapshot | null>(null);
  const deviceCacheTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastDeviceCacheWrite = useRef(0);
  const begin = (domain: CacheDomain) => {
    const sequence = (requestsRef.current[domain] || 0) + 1;
    requestsRef.current[domain] = sequence;
    return sequence;
  };

  const handleFailure = useCallback((result: any) => {
    if (result?.status === 401 || result?.status === 403) markUnauthorized(result);
    if (result?.networkError || result?.status >= 500) setServerUnreachable(true);
  }, [markUnauthorized]);

  const loadRuns = useCallback(async (items: any[]) => {
    if (!client) return;
    const entries = await Promise.all(items.slice(0, 25).map(async (workflow) => {
      const result = await client.listRuns(workflow.id, 3);
      return result.success && Array.isArray(result.data?.runs) ? [workflow.id, result.data.runs] as const : null;
    }));
    if (isCurrentSession()) setRunsByWorkflow((previous) => ({ ...previous, ...Object.fromEntries(entries.filter((entry) => entry !== null)) }));
  }, [client, isCurrentSession]);

  const writeSnapshot = useCallback((snapshot: CacheSnapshot) => {
    if (!offlineCache || !isCurrentSession()) return;
    void offlineCache.write(snapshot).then(async () => {
      if (!isCurrentSession()) return;
      setCacheSavedAt((previous) => Math.max(previous, snapshot.savedAt));
      const bytes = await offlineCache.getUsage();
      if (isCurrentSession()) setCacheBytes(bytes);
    }).catch((reason) => { if (isCurrentSession() && !(reason instanceof Error && reason.message === 'Offline cache is locked.')) setCacheError(reason instanceof Error ? reason.message : 'Offline data could not be saved.'); });
  }, [isCurrentSession, offlineCache]);

  const flushDeviceSnapshot = useCallback(() => {
    if (deviceCacheTimer.current) clearTimeout(deviceCacheTimer.current);
    deviceCacheTimer.current = null;
    const snapshot = pendingDeviceSnapshot.current;
    pendingDeviceSnapshot.current = null;
    if (!snapshot) return;
    lastDeviceCacheWrite.current = Date.now();
    writeSnapshot(snapshot);
  }, [writeSnapshot]);

  useEffect(() => () => {
    if (deviceCacheTimer.current) clearTimeout(deviceCacheTimer.current);
    deviceCacheTimer.current = null;
    pendingDeviceSnapshot.current = null;
    lastDeviceCacheWrite.current = 0;
  }, [offlineCache]);

  const applyDomain = useCallback((domain: CacheDomain, data: any, savedAt: number, fromCache: boolean) => {
    if (!fromCache) setDomainErrors((previous) => {
      if (!previous[domain]) return previous;
      const next = { ...previous };
      delete next[domain];
      return next;
    });
    if (domain === 'devices') {
      recordsRef.current = hydrateDeviceHubRecords(data, recordsRef.current) || new Map();
      setRealtimeDevices(publishDeviceHubDevices(recordsRef.current.entries()));
      setLastUpdatedAt(savedAt);
    } else if (domain === 'ersDevices' || domain === 'groups' || domain === 'rooms' || domain === 'tags') {
      const key = domain === 'groups' ? 'ersGroups' : domain;
      setInventory((previous: any) => ({ ...previous, [key]: data }));
    } else if (domain === 'dashboard') setDashboard(data);
    else if (domain === 'automations') {
      const workflows = list(data?.workflows);
      setWorkflows(workflows);
      if (!fromCache) void loadRuns(workflows);
    }
    appliedRef.current[domain] = (appliedRef.current[domain] || 0) + 1;
    setCacheTimes((previous) => ({ ...previous, [domain]: savedAt }));
    if (!fromCache && offlineCache) {
      try {
        const sanitized = sanitizeOfflineDomain(domain, data);
        const snapshot = { domain, savedAt, data: sanitized };
        if (domain === 'devices') {
          pendingDeviceSnapshot.current = snapshot;
          const delay = Math.max(0, DEVICE_CACHE_INTERVAL_MS - (Date.now() - lastDeviceCacheWrite.current));
          if (!delay) flushDeviceSnapshot();
          else if (!deviceCacheTimer.current) deviceCacheTimer.current = setTimeout(flushDeviceSnapshot, delay);
        } else writeSnapshot(snapshot);
      } catch (reason) { setCacheError(reason instanceof Error ? reason.message : 'Offline data could not be saved.'); }
    }
  }, [flushDeviceSnapshot, loadRuns, offlineCache, writeSnapshot]);

  const loadDevices = useCallback(async () => {
    if (!client) return false;
    const sequence = begin('devices');
    const result = await client.listDevices();
    if (!isCurrentSession() || requestsRef.current.devices !== sequence) return false;
    if (!result.success || !Array.isArray(result.data)) {
      setDomainErrors((previous) => ({ ...previous, devices: 'Device state could not be refreshed.' }));
      handleFailure(result);
      return false;
    }
    applyDomain('devices', result.data, Date.now(), false);
    setServerUnreachable(false);
    return true;
  }, [applyDomain, client, handleFailure, isCurrentSession]);

  const fetchSnapshot = useCallback(async () => {
    if (!client) return null;
    const sequences = Object.fromEntries(CACHE_DOMAINS.map((domain) => [domain, begin(domain)])) as Record<CacheDomain, number>;
    const [devices, ersDevices, groups, rooms, tags, dashboardResult, catalog, workflowResult, registry] = await Promise.all([
      client.listDevices(),
      client.listErsDevices(),
      client.listErsGroups(),
      client.listErsRooms(),
      client.listErsTags(),
      client.getDashboard(),
      client.getWidgetCatalog(),
      client.listWorkflows(),
      client.getIntegrationRegistry(),
    ]);
    if (!isCurrentSession()) return null;
    return { devices, ersDevices, groups, rooms, tags, dashboardResult, catalog, workflowResult, registry, sequences };
  }, [client, isCurrentSession]);

  const applySnapshot = useCallback((snapshot: any, silent: boolean) => {
    if (!snapshot) return;
    const { devices: deviceResult, ersDevices, groups, rooms, tags, dashboardResult, catalog, workflowResult, registry, sequences } = snapshot;
    const domains: [CacheDomain, any][] = [['devices', deviceResult], ['ersDevices', ersDevices], ['groups', groups], ['rooms', rooms], ['tags', tags], ['dashboard', dashboardResult], ['automations', workflowResult]];
    const denied = domains.find(([, result]) => result?.status === 401 || result?.status === 403);
    if (denied) { handleFailure(denied[1]); setLoading(false); return; }
    let accepted = false;
    for (const [domain, result] of domains) {
      if (requestsRef.current[domain] !== sequences[domain]) continue;
      accepted = true;
      const valid = domain === 'dashboard' ? result?.data && typeof result.data === 'object' : domain === 'automations' ? Array.isArray(result?.data?.workflows) : Array.isArray(result?.data);
      if (result?.success && valid) applyDomain(domain, result.data, Date.now(), false);
      else {
        setDomainErrors((previous) => ({ ...previous, [domain]: 'This section could not be refreshed.' }));
        if (!result?.success) handleFailure(result);
      }
    }
    if (requestsRef.current.ersDevices === sequences.ersDevices && !ersDevices.success) {
      handleFailure(ersDevices);
      if (!silent) setError(ersDevices.status === 403 ? 'Your account does not have access to this home.' : 'Home data could not be loaded.');
    } else if (requestsRef.current.ersDevices === sequences.ersDevices) setError('');
    if (catalog.success) setRemoteCatalog(list(catalog.data));
    if (registry.success) setIntegrations(list(registry.data?.integrations));
    if ((requestsRef.current.devices === sequences.devices && deviceResult.success) || (requestsRef.current.ersDevices === sequences.ersDevices && ersDevices.success)) setServerUnreachable(false);
    if (accepted) setLoading(false);
  }, [applyDomain, handleFailure]);

  const loadAll = useCallback(async ({ silent = false } = {}) => {
    applySnapshot(await fetchSnapshot(), silent);
  }, [applySnapshot, fetchSnapshot]);

  useEffect(() => {
    if (!offlineCache || !['ready', 'offline-ready'].includes(status)) return undefined;
    let active = true;
    void offlineCache.readAll().then((snapshots: CacheSnapshot[]) => {
      if (!active || !isCurrentSession()) return;
      for (const snapshot of snapshots) {
        if (appliedRef.current[snapshot.domain]) continue;
        if (snapshot.savedAt > Date.now()) throw new Error('Saved data has an invalid timestamp.');
        if (!isSnapshotCurrent(snapshot.savedAt)) continue;
        applyDomain(snapshot.domain, sanitizeOfflineDomain(snapshot.domain, snapshot.data), snapshot.savedAt, true);
      }
      setCacheSavedAt(snapshots.filter((snapshot) => isSnapshotCurrent(snapshot.savedAt)).reduce((latest, snapshot) => Math.max(latest, snapshot.savedAt), 0));
      void offlineCache.getUsage().then(setCacheBytes).catch((reason) => setCacheError(reason instanceof Error ? reason.message : 'Offline storage usage could not be read.'));
      if (status === 'offline-ready') setLoading(false);
    }).catch((reason) => {
      if (!active || !isCurrentSession()) return;
      setCacheError(reason instanceof Error ? reason.message : 'Offline data could not be read.');
      if (status === 'offline-ready') setLoading(false);
    });
    return () => { active = false; };
  }, [applyDomain, isCurrentSession, offlineCache, status]);

  // The provider is keyed by server and user, so each session starts with empty state.
  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    void fetchSnapshot().then((snapshot) => {
      if (active) applySnapshot(snapshot, false);
    });
    return () => {
      active = false;
    };
  }, [applySnapshot, enabled, fetchSnapshot]);

  useEffect(() => {
    if (!enabled) return undefined;
    const subscription = AppState.addEventListener('change', (next) => {
      const wasActive = appActiveRef.current;
      appActiveRef.current = next === 'active';
      if (wasActive && next !== 'active') flushDeviceSnapshot();
      if (!wasActive && next === 'active') void loadAll({ silent: true });
    });
    const devicePoll = setInterval(() => { if (appActiveRef.current) void loadDevices(); }, DEVICE_POLL_MS);
    const inventoryPoll = setInterval(() => { if (appActiveRef.current) void loadAll({ silent: true }); }, INVENTORY_REFRESH_MS);
    const clockTimer = setInterval(() => setClock(Date.now()), 30000);
    return () => {
      subscription.remove();
      clearInterval(devicePoll);
      clearInterval(inventoryPoll);
      clearInterval(clockTimer);
    };
  }, [enabled, flushDeviceSnapshot, loadAll, loadDevices]);

  useEffect(() => {
    let mounted = true;
    void getNetworkStateAsync().then((state) => {
      if (mounted) setNetworkOffline(state.isConnected === false);
    }).catch(() => {});
    const subscription = addNetworkStateListener((state) => {
      const offline = state.isConnected === false;
      setNetworkOffline(offline);
      if (offline) flushDeviceSnapshot();
      if (!offline && enabled) void loadAll({ silent: true });
      else if (!offline && status === 'offline-ready') void retry();
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, [enabled, flushDeviceSnapshot, loadAll, retry, status]);

  const merged = useMemo(() => buildInventoryView({ ...inventory, realtimeDevices }), [inventory, realtimeDevices]);
  const rawDevices = useMemo(() => {
    const boundIds = new Set(merged.devices.flatMap((device: any) => device.hdpIds || []));
    return [...merged.devices, ...realtimeDevices.filter((device) => !boundIds.has(device.hdpId))];
  }, [merged.devices, realtimeDevices]);
  const devices = useMemo(() => rawDevices.map((device: any) => toMobileDevice(device)), [rawDevices]);
  const groups = useMemo(() => merged.groups.map((group: any) => toMobileGroup(group)), [merged.groups]);
  const rooms = useMemo(() => toMobileRooms(inventory.rooms, devices), [devices, inventory.rooms]);
  const automations = useMemo(() => workflows.map((workflow) => toMobileAutomation(workflow, runsByWorkflow[workflow.id] || [])), [runsByWorkflow, workflows]);
  const widgetCatalog = useMemo(() => {
    const local = listLocalWidgetCatalog();
    const ids = new Set(remoteCatalog.map((item) => item?.id));
    return [...remoteCatalog, ...local.filter((item: any) => !ids.has(item.id))];
  }, [remoteCatalog]);
  const offline = status === 'offline-ready' || networkOffline || serverUnreachable;

  const sendDeviceCommand = useCallback(async (device: any, payload: any) => {
    const key = device?.key || device?.commandDeviceId;
    const commandId = device?.commandDeviceId;
    if (!client || !commandId || offline || !payload) return false;
    setCommands((current) => ({ ...current, [key]: { status: 'sending', payload } }));
    const result = await client.sendDeviceCommand(commandId, { ...payload, correlation_id: createCorrelationId() });
    if (!isCurrentSession()) return false;
    if (!result.success) {
      handleFailure(result);
      setCommands((current) => ({ ...current, [key]: { status: 'failed', payload, error: result.error || 'The command failed.' } }));
      return false;
    }
    setCommands((current) => ({ ...current, [key]: { status: 'queued', payload } }));
    const deadline = Date.now() + COMMAND_CONFIRM_TIMEOUT_MS;
    while (Date.now() < deadline) {
      await sleep(700);
      const latest = await client.listDevices();
      if (!isCurrentSession()) return false;
      if (latest.success && Array.isArray(latest.data)) {
        recordsRef.current = hydrateDeviceHubRecords(latest.data, recordsRef.current) || recordsRef.current;
        const published = publishDeviceHubDevices(recordsRef.current.entries());
        setRealtimeDevices(published);
        setLastUpdatedAt(Date.now());
        const updated = published.find((item: any) => item.hdpId === commandId || item.id === commandId);
        if (updated && stateMatchesCommand(updated, payload)) {
          setCommands((current) => ({ ...current, [key]: { status: 'confirmed', payload } }));
          setTimeout(() => setCommands((current) => {
            const next = { ...current };
            if (next[key]?.status === 'confirmed') delete next[key];
            return next;
          }), 1500);
          return true;
        }
      }
    }
    setCommands((current) => ({ ...current, [key]: { status: 'timed-out', payload, error: 'The device has not confirmed the change yet.' } }));
    return false;
  }, [client, handleFailure, isCurrentSession, offline]);

  const sendGroupPower = useCallback(async (group: any, on: boolean) => {
    const toggleInput = group?.quickControl?.toggleInput;
    if (!toggleInput) return { ok: 0, failed: 0 };
    const targets = group.memberDevices.filter((device: any) => device.availability !== 'unavailable' && device.power !== 'not-supported');
    const results = await Promise.all(targets.map((device: any) => sendDeviceCommand(device, buildPayloadForInput(toggleInput, on))));
    return { ok: results.filter(Boolean).length, failed: results.filter((item) => !item).length };
  }, [sendDeviceCommand]);

  const setAutomationEnabled = useCallback(async (automation: any, nextEnabled: boolean) => {
    if (!client || offline) return false;
    const result = nextEnabled ? await client.enableWorkflow(automation.id) : await client.disableWorkflow(automation.id);
    if (!isCurrentSession()) return false;
    if (!result.success) {
      handleFailure(result);
      return false;
    }
    setWorkflows((current) => current.map((workflow) => (workflow.id === automation.id ? { ...workflow, enabled: nextEnabled } : workflow)));
    return true;
  }, [client, handleFailure, isCurrentSession, offline]);

  const runAutomation = useCallback(async (automation: any) => {
    if (!client || offline || !automation?.canRunManually) return false;
    setAutomationRuns((current) => ({ ...current, [automation.id]: 'queued' }));
    const result = await client.runWorkflow(automation.id, createIdempotencyKey());
    if (!isCurrentSession()) return false;
    if (!result.success || !result.data?.run_id) {
      handleFailure(result);
      setAutomationRuns((current) => ({ ...current, [automation.id]: 'failed' }));
      return false;
    }
    const runId = result.data.run_id;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      await sleep(1000);
      const run = await client.getRun(runId);
      if (!isCurrentSession()) return false;
      const runStatus = String(run.data?.run?.status || '').toLowerCase();
      if (runStatus) setAutomationRuns((current) => ({ ...current, [automation.id]: runStatus }));
      if (['success', 'succeeded', 'completed', 'failed', 'error', 'cancelled'].includes(runStatus)) {
        const runs = await client.listRuns(automation.id, 3);
        if (!isCurrentSession()) return false;
        if (runs.success) setRunsByWorkflow((current) => ({ ...current, [automation.id]: list(runs.data?.runs) }));
        return !['failed', 'error', 'cancelled'].includes(runStatus);
      }
    }
    return true;
  }, [client, handleFailure, isCurrentSession, offline]);

  const saveDashboardDoc = useCallback(async (doc: any) => {
    if (!client || !dashboard || offline) return { ok: false, error: 'Dashboard changes are unavailable offline.' };
    const result = await client.updateDashboard(dashboard.layout_version, doc);
    if (!isCurrentSession()) return { ok: false, error: 'The session changed before the dashboard update completed.' };
    if (result.success) {
      applyDomain('dashboard', result.data, Date.now(), false);
      return { ok: true };
    }
    if (result.status === 409) {
      const latest = await client.getDashboard();
      if (!isCurrentSession()) return { ok: false, error: 'The session changed before the dashboard could be refreshed.' };
      if (latest.success) {
        setDashboard(latest.data);
        return { ok: false, conflict: true, error: 'The dashboard changed on another device. The latest version was loaded.' };
      }
      handleFailure(latest);
      return { ok: false, conflict: true, error: 'The dashboard changed on another device. The latest version could not be loaded; refresh before retrying.' };
    }
    handleFailure(result);
    return { ok: false, error: result.error || 'Dashboard changes could not be saved.' };
  }, [applyDomain, client, dashboard, handleFailure, isCurrentSession, offline]);

  const getWeather = useCallback(async (settings: any) => {
    if (!client) return null;
    const lat = settings?.lat;
    const lon = settings?.lon;
    const city = settings?.city || settings?.location || '';
    const hasCoordinates = lat != null && lon != null && String(lat).trim() !== '' && String(lon).trim() !== '' && Number.isFinite(Number(lat)) && Number.isFinite(Number(lon));
    if (!hasCoordinates && !city) return { empty: true };
    const result = await client.getWeather(hasCoordinates ? { lat, lon } : { city });
    if (!isCurrentSession()) return { error: 'The session changed.' };
    return result.success ? result.data : { error: result.error || 'Weather is unavailable.' };
  }, [client, isCurrentSession]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { if (status === 'offline-ready') await retry(); else await loadAll({ silent: true }); }
    finally { setRefreshing(false); }
  }, [loadAll, retry, status]);

  const value = useMemo<HomeDataContextValue>(() => ({
    loading,
    refreshing,
    error,
    offline,
    lastUpdatedAt,
    freshness: formatFreshness(lastUpdatedAt, clock),
    cacheTimes,
    cacheSavedAt: offlineCache ? cacheSavedAt : 0,
    cacheBytes: offlineCache ? cacheBytes : 0,
    missingOfflineDomains: status === 'offline-ready' ? CACHE_DOMAINS.filter((domain) => !cacheTimes[domain]) : [],
    cacheError: cacheError || offlineCacheError || '',
    usingOfflineCache: status === 'offline-ready',
    domainErrors,
    devices,
    rawDevices,
    groups,
    rooms,
    tags: inventory.tags,
    automations,
    dashboard,
    widgetCatalog,
    integrations,
    commands,
    automationRuns,
    refresh,
    sendDeviceCommand,
    sendGroupPower,
    setAutomationEnabled,
    runAutomation,
    saveDashboardDoc,
    getWeather,
  }), [automationRuns, automations, cacheBytes, cacheError, cacheSavedAt, cacheTimes, clock, commands, dashboard, devices, domainErrors, error, getWeather, groups, integrations, inventory.tags, lastUpdatedAt, loading, offline, offlineCache, offlineCacheError, rawDevices, refresh, refreshing, rooms, runAutomation, saveDashboardDoc, sendDeviceCommand, sendGroupPower, setAutomationEnabled, status, widgetCatalog]);

  return <HomeDataContext.Provider value={value}>{children}</HomeDataContext.Provider>;
}

export function useHomeData() {
  const value = useContext(HomeDataContext);
  if (!value) throw new Error('useHomeData must be used within HomeDataProvider');
  return value;
}

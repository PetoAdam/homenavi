import { useCallback, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { listErsDevices, listErsGroups, listErsRooms, listErsTags } from '../services/entityRegistryService';
import { getSharedWebSocket, wsUrlForPath } from '../services/realtime/sharedWebSocket';
import { clearStaleResourceCache, readStaleResourceCache, writeStaleResourceCache } from '../utils/staleResourceCache';
import { queryKeys } from '../state/queryKeys';
import {
  buildRealtimeDeviceIndex,
  buildRoomIndex,
  mergeErsDevices,
  mergeErsGroups,
} from '../core/inventoryModel';

export { mergeErsDeviceWithRealtime } from '../core/inventoryModel';

const ERS_INVENTORY_CACHE_TTL_MS = 30 * 1000;

function normalizeArray(value) {
  return Array.isArray(value) ? value : [];
}

export function ersInventoryScopeFromAccessToken(accessToken) {
  return accessToken ? accessToken.slice(-16) : 'anonymous';
}

export async function fetchErsInventorySnapshot(accessToken) {
  const [devRes, groupRes, roomRes, tagRes] = await Promise.all([
    listErsDevices(accessToken),
    listErsGroups(accessToken),
    listErsRooms(accessToken),
    listErsTags(accessToken),
  ]);

  if (!devRes.success) {
    throw new Error(devRes.error || 'Failed to load ERS devices');
  }

  return {
    devices: normalizeArray(devRes.data),
    groups: groupRes.success ? normalizeArray(groupRes.data) : [],
    rooms: roomRes.success ? normalizeArray(roomRes.data) : [],
    tags: tagRes.success ? normalizeArray(tagRes.data) : [],
  };
}

export function ersInventoryQueryOptions(accessToken, { enabled = true, initialData } = {}) {
  const scope = ersInventoryScopeFromAccessToken(accessToken);
  return {
    queryKey: queryKeys.ers.inventory(scope),
    queryFn: async () => fetchErsInventorySnapshot(accessToken),
    enabled,
    staleTime: ERS_INVENTORY_CACHE_TTL_MS,
    initialData,
    initialDataUpdatedAt: typeof initialData !== 'undefined' ? 0 : undefined,
  };
}

export default function useErsInventory({ enabled, accessToken, realtimeDevices }) {
  const cacheKey = useMemo(() => {
    if (!accessToken) return '';
    return `homenavi:ers:inventory:${ersInventoryScopeFromAccessToken(accessToken)}`;
  }, [accessToken]);
  const queryEnabled = Boolean(enabled && accessToken);
  const cached = useMemo(
    () => (queryEnabled ? readStaleResourceCache(cacheKey, ERS_INVENTORY_CACHE_TTL_MS) : null),
    [cacheKey, queryEnabled],
  );

  const inventoryQuery = useQuery(ersInventoryQueryOptions(accessToken, {
    enabled: queryEnabled,
    initialData: cached
      ? {
        devices: normalizeArray(cached.devices),
        groups: normalizeArray(cached.groups),
        rooms: normalizeArray(cached.rooms),
        tags: normalizeArray(cached.tags),
      }
      : undefined,
  }));

  const ersDevices = normalizeArray(inventoryQuery.data?.devices);
  const ersGroups = normalizeArray(inventoryQuery.data?.groups);
  const rooms = normalizeArray(inventoryQuery.data?.rooms);
  const tags = normalizeArray(inventoryQuery.data?.tags);

  const refresh = useCallback(async () => {
    if (!queryEnabled) return;
    await inventoryQuery.refetch();
  }, [inventoryQuery, queryEnabled]);

  useEffect(() => {
    if (!queryEnabled) {
      clearStaleResourceCache(cacheKey);
      return;
    }
  }, [cacheKey, queryEnabled]);

  useEffect(() => {
    if (!queryEnabled || !inventoryQuery.data) return;
    writeStaleResourceCache(cacheKey, inventoryQuery.data);
  }, [cacheKey, inventoryQuery.data, queryEnabled]);

  useEffect(() => {
    if (!queryEnabled) return undefined;

    let cancelled = false;
    let refreshTimer;
    let pollTimer;

    const clearRefreshTimer = () => {
      if (refreshTimer) window.clearTimeout(refreshTimer);
      refreshTimer = null;
    };

    const clearPollTimer = () => {
      if (pollTimer) window.clearInterval(pollTimer);
      pollTimer = null;
    };

    const ensurePolling = () => {
      if (pollTimer) return;
      pollTimer = window.setInterval(() => {
        if (cancelled) return;
        void refresh();
      }, 15000);
    };

    const wsUrl = wsUrlForPath('/ws/ers');
    const channel = getSharedWebSocket(wsUrl);

    const unsubMessage = channel.subscribe(() => {
      if (cancelled) return;
      clearRefreshTimer();
      refreshTimer = window.setTimeout(() => {
        void refresh();
      }, 150);
    });

    const unsubStatus = channel.onStatus(({ status }) => {
      if (cancelled) return;
      if (status === 'open') {
        clearPollTimer();
      } else if (status === 'closed' || status === 'error') {
        ensurePolling();
      }
    });

    // Safety net until the shared WS opens (or if it's blocked).
    ensurePolling();

    return () => {
      cancelled = true;
      clearRefreshTimer();
      clearPollTimer();

      unsubMessage();
      unsubStatus();
    };
  }, [queryEnabled, refresh]);

  const realtimeByHdpId = useMemo(() => buildRealtimeDeviceIndex(realtimeDevices), [realtimeDevices]);
  const roomById = useMemo(() => buildRoomIndex(rooms), [rooms]);
  const devices = useMemo(() => mergeErsDevices(ersDevices, realtimeByHdpId, roomById), [ersDevices, realtimeByHdpId, roomById]);
  const groups = useMemo(() => mergeErsGroups(ersGroups, realtimeByHdpId, roomById), [ersGroups, realtimeByHdpId, roomById]);

  return {
    devices,
    ersDevices,
    groups,
    ersGroups,
    rooms,
    tags,
    loading: queryEnabled ? inventoryQuery.isLoading : false,
    error: queryEnabled ? (inventoryQuery.error?.message || '') : '',
    refresh,
  };
}

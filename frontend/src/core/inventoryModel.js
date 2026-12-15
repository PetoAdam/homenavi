import { applyDevicePresentation } from '../utils/devicePresentation';

// Platform-neutral merge of ERS inventory with Device Hub realtime devices.

function normalizeArray(value) {
  return Array.isArray(value) ? value : [];
}

function safeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function parseProtocolFromHdpId(hdpId) {
  const raw = safeString(hdpId);
  if (!raw) return '';
  const idx = raw.indexOf('/');
  if (idx === -1) return '';
  return raw.slice(0, idx).toLowerCase();
}

export function mergeErsDeviceWithRealtime(device, realtimeByHdpId, roomById) {
  const ersId = safeString(device?.id);
  const hdpIds = normalizeArray(device?.hdp_external_ids || device?.hdpIds).map(safeString).filter(Boolean);
  const hdpId = hdpIds.find((id) => realtimeByHdpId.has(id)) || hdpIds[0] || '';
  const rt = hdpId ? realtimeByHdpId.get(hdpId) : null;
  const protocol = parseProtocolFromHdpId(hdpId);
  const roomId = device?.room_id ? safeString(device.room_id) : '';
  const room = roomId ? roomById.get(roomId) : null;
  const name = safeString(device?.name) || hdpId || ersId;

  return applyDevicePresentation({
    ...rt,
    ...device,
    ersId,
    hdpIds,
    hdpId: safeString(hdpId),
    id: safeString(hdpId) || ersId,
    protocol: protocol || safeString(rt?.protocol),
    displayName: name,
    name,
    room,
    roomName: safeString(room?.name),
    tags: normalizeArray(device?.tags),
  });
}

export function buildRealtimeDeviceIndex(realtimeDevices) {
  const index = new Map();
  normalizeArray(realtimeDevices).forEach((device) => {
    const id = safeString(device?.hdpId || device?.device_id || device?.id || device?.externalId);
    if (id && !index.has(id)) index.set(id, device);
  });
  return index;
}

export function buildRoomIndex(rooms) {
  const index = new Map();
  normalizeArray(rooms).forEach((room) => {
    const id = safeString(room?.id);
    if (id) index.set(id, room);
  });
  return index;
}

export function mergeErsDevices(ersDevices, realtimeByHdpId, roomById) {
  return normalizeArray(ersDevices).map((device) => mergeErsDeviceWithRealtime(device, realtimeByHdpId, roomById));
}

export function mergeErsGroups(ersGroups, realtimeByHdpId, roomById) {
  return normalizeArray(ersGroups).map((group) => ({
    ...group,
    id: safeString(group?.id),
    slug: safeString(group?.slug),
    name: safeString(group?.name) || safeString(group?.slug) || safeString(group?.id),
    description: safeString(group?.description),
    deviceIds: normalizeArray(group?.device_ids).map(safeString).filter(Boolean),
    hdpIds: normalizeArray(group?.hdp_external_ids).map(safeString).filter(Boolean),
    devices: normalizeArray(group?.devices).map((device) => mergeErsDeviceWithRealtime(device, realtimeByHdpId, roomById)),
  }));
}

export function buildInventoryView({ ersDevices, ersGroups, rooms, realtimeDevices }) {
  const realtimeByHdpId = buildRealtimeDeviceIndex(realtimeDevices);
  const roomById = buildRoomIndex(rooms);
  return {
    devices: mergeErsDevices(ersDevices, realtimeByHdpId, roomById),
    groups: mergeErsGroups(ersGroups, realtimeByHdpId, roomById),
  };
}

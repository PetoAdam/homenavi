import { readRoomGeometryFromErsMeta } from '../components/Map/mapErsMeta';
import { intersectSharedInputs } from '../utils/groupControls';
import { resolveQuickControlGroup } from '../utils/quickControls';
import { toMobileDevice } from './deviceViewModel';

// Shared group, room and automation models for compact mobile presentation.

function list(value) {
  return Array.isArray(value) ? value : [];
}

export function toMobileGroup(group) {
  const memberDevices = list(group?.devices).map((device) => toMobileDevice(device));
  const summary = { on: 0, off: 0, unavailable: 0, unknown: 0, controllable: 0 };
  memberDevices.forEach((device) => {
    if (device.availability === 'unavailable') summary.unavailable += 1;
    else if (device.power === 'on') summary.on += 1;
    else if (device.power === 'off') summary.off += 1;
    else summary.unknown += 1;
    if (device.availability !== 'unavailable' && device.power !== 'not-supported') summary.controllable += 1;
  });
  const quickControl = resolveQuickControlGroup(group);
  let aggregatePower = 'not-supported';
  if (quickControl) {
    if (summary.on && summary.off) aggregatePower = 'mixed';
    else if (summary.on) aggregatePower = 'on';
    else if (summary.off) aggregatePower = 'off';
    else aggregatePower = 'unknown';
  }
  return {
    id: group?.id || '',
    name: group?.name || 'Group',
    description: group?.description || '',
    memberDevices,
    memberCount: memberDevices.length,
    powerSummary: summary,
    aggregatePower,
    quickControl,
    sharedControls: intersectSharedInputs(list(group?.devices)),
    rooms: [...new Set(memberDevices.map((device) => device.roomName).filter(Boolean))],
    raw: group,
  };
}

export function formatGroupSummary(group) {
  const { on, unavailable } = group.powerSummary;
  const known = group.memberCount - unavailable;
  const parts = [`${on} of ${known} on`];
  if (unavailable) parts.push(`${unavailable} unavailable`);
  return parts.join(' · ');
}

function numericValue(value) {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function roomTemperature(room, devices) {
  const configured = room?.meta?.map?.temperature_device_id || room?.meta?.temperature_device_id;
  const candidates = devices.filter((device) => device.availability !== 'unavailable' && numericValue(device.raw?.state?.temperature) !== null);
  const source = configured ? candidates.find((device) => [device.ersId, device.hdpId, device.key].includes(configured)) : (candidates.length === 1 ? candidates[0] : null);
  if (!source) return null;
  return { value: numericValue(source.raw.state.temperature), unit: '°', sourceDeviceId: source.key, updatedAt: source.stateUpdatedAt };
}

function isLight(device) {
  const text = [device.icon, device.type, device.raw?.description, device.name].join(' ').toLowerCase();
  return /\b(light|lamp|bulb|pendant)\b/.test(text);
}

export function toMobileRooms(rooms, devices) {
  const mappedDevices = list(devices).map((device) => (device?.raw ? device : toMobileDevice(device)));
  return list(rooms).map((room) => {
    const roomDevices = mappedDevices.filter((device) => device.roomId === room?.id);
    const lights = roomDevices.filter((device) => isLight(device) && device.availability !== 'unavailable' && (device.power === 'on' || device.power === 'off'));
    return {
      id: room?.id || '',
      name: room?.name || 'Room',
      geometry: readRoomGeometryFromErsMeta(room)?.points || [],
      devices: roomDevices,
      temperature: roomTemperature(room, roomDevices),
      lightsOn: lights.length ? lights.filter((device) => device.power === 'on').length : null,
      raw: room,
    };
  });
}

function parseDefinition(workflow) {
  const raw = workflow?.definition;
  if (!raw) return { nodes: [], edges: [] };
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return { nodes: [], edges: [] };
    }
  }
  return raw;
}

function nodeData(node) {
  if (!node?.data) return {};
  if (typeof node.data === 'string') {
    try {
      return JSON.parse(node.data);
    } catch {
      return {};
    }
  }
  return node.data;
}

function describeCron(cron) {
  const parts = String(cron || '').trim().split(/\s+/);
  const fields = parts.length === 6 ? parts.slice(1) : parts;
  if (fields.length !== 5) return 'Scheduled';
  const [minute, hour, dayOfMonth, month, dayOfWeek] = fields;
  if (/^\d+$/.test(minute) && /^\d+$/.test(hour) && dayOfMonth === '*' && month === '*' && dayOfWeek === '*') {
    return `Every day at ${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
  }
  return 'Scheduled';
}

function describeTargets(targets) {
  if (!targets) return 'devices';
  if (targets.selector) return targets.selector.replace(/^(group|tag):/, '');
  if (Array.isArray(targets.ids)) return targets.ids.length === 1 ? targets.ids[0] : `${targets.ids.length} devices`;
  return 'devices';
}

export function describeAutomationNode(node) {
  const kind = String(node?.kind || '').toLowerCase();
  const data = nodeData(node);
  switch (kind) {
  case 'trigger.manual':
    return 'Manual';
  case 'trigger.schedule':
    return describeCron(data.cron);
  case 'trigger.device_state':
    return `When ${data.key || 'device state'} changes`;
  case 'action.send_command':
    return `Send ${data.command || data.capability_id || 'command'} to ${describeTargets(data.targets)}`;
  case 'action.integration':
    return `Run ${data.action_id || 'integration action'}`;
  case 'action.notify_email':
    return `Email ${data.subject || 'notification'}`;
  case 'logic.sleep':
    return `Wait ${data.duration_sec || 0} seconds`;
  case 'logic.if':
    return 'Check condition';
  case 'logic.for':
    return `Repeat ${data.count || 0} times`;
  default:
    return kind ? kind.replace(/[._]/g, ' ') : 'Step';
  }
}

export function toMobileAutomation(workflow, runs = []) {
  const definition = parseDefinition(workflow);
  const nodes = list(definition.nodes);
  const triggers = nodes.filter((node) => String(node?.kind || '').startsWith('trigger.'));
  const actions = nodes.filter((node) => !String(node?.kind || '').startsWith('trigger.'));
  const hasManual = triggers.some((node) => String(node?.kind || '').toLowerCase() === 'trigger.manual');
  const latestRun = list(runs)[0];
  return {
    id: workflow?.id || '',
    name: workflow?.name || 'Automation',
    enabled: Boolean(workflow?.enabled),
    triggerSummaries: triggers.map(describeAutomationNode),
    triggerKinds: [...new Set(triggers.map((node) => describeAutomationNode(node) === 'Manual' ? 'Manual' : String(node.kind).replace('trigger.', '').replace('_', ' ')))],
    actionSummaries: actions.map(describeAutomationNode),
    hasManualTrigger: hasManual,
    canRunManually: Boolean(workflow?.enabled) && hasManual,
    latestRun: latestRun ? {
      id: latestRun.id,
      status: latestRun.status,
      startedAt: latestRun.started_at,
      finishedAt: latestRun.finished_at,
      error: latestRun.error,
    } : null,
    raw: workflow,
  };
}

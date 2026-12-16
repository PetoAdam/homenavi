import { expect, test } from '@jest/globals';

import { buildInventoryView, hydrateDeviceHubRecords, publishDeviceHubDevices, toMobileAutomation, toMobileDevice, toMobileGroup, toMobileRooms } from '@/shared/core';
import { sanitizeOfflineDomain } from './offlineSanitize';

test('retains backend device and registry semantics while excluding secrets', () => {
  const hdp = [{ id: 'db-id', device_id: 'zigbee/0x00124b0000000001', protocol: 'zigbee', type: 'light', online: true, state: { on: true, brightness: 120, temperature: 21.5, password: 'secret', pin: 1234 }, capabilities: [{ id: 'on', property: 'on', kind: 'binary', value_type: 'boolean', access: { read: true, write: true }, metadata: { token: 'secret' } }], inputs: [{ id: 'on', type: 'toggle', property: 'on', token: 'secret' }] }];
  const ers = [{ id: 'ers-1', name: 'Lamp', room_id: 'room-1', hdp_external_ids: ['zigbee/0x00124b0000000001'], tags: [], meta: { password: 'secret', map: { x: '10', y: '20', favoriteFields: ['brightness'] } } }];
  const rooms = [{ id: 'room-1', name: 'Living room', meta: { map: { points: [{ x: '0', y: '0' }, { x: '100', y: '0' }, { x: '100', y: '100' }] } } }];
  const cleanHdp = sanitizeOfflineDomain('devices', hdp) as any[];
  const cleanErs = sanitizeOfflineDomain('ersDevices', ers) as any[];
  const cleanRooms = sanitizeOfflineDomain('rooms', rooms) as any[];
  const cleanGroups = sanitizeOfflineDomain('groups', [{ id: 'group-1', slug: 'lights', name: 'Lights', device_ids: ['ers-1'], hdp_external_ids: ['zigbee/0x00124b0000000001'], devices: ers }]) as any[];
  expect(JSON.stringify([cleanHdp, cleanErs, cleanRooms])).not.toContain('secret');
  expect(cleanHdp[0].state).toEqual({ on: true, brightness: 120, temperature: 21.5 });
  const records = hydrateDeviceHubRecords(cleanHdp, new Map());
  if (!records) throw new Error('Backend device fixture was not accepted.');
  const realtime = publishDeviceHubDevices(records.entries());
  const merged = buildInventoryView({ ersDevices: cleanErs, ersGroups: cleanGroups, rooms: cleanRooms, realtimeDevices: realtime });
  const mobile = toMobileDevice(merged.devices[0]);
  expect(mobile).toMatchObject({ name: 'Lamp', roomId: 'room-1', mapPosition: { x: 10, y: 20 }, power: 'on' });
  expect(mobile.favoriteFields[0]).toMatchObject({ key: 'brightness', displayValue: '120' });
  expect(toMobileRooms(cleanRooms, [mobile])[0].geometry).toHaveLength(3);
  expect(toMobileGroup(merged.groups[0])).toMatchObject({ name: 'Lights', memberCount: 1, powerSummary: { on: 1 } });
});

test('keeps safe dashboard layouts and automation summaries without integration payloads or workflow arguments', () => {
  const dashboard = { dashboard_id: 'd', layout_version: 3, doc: { items: [{ instance_id: 'one', widget_type: 'homenavi.device', settings: { device_id: 'ers-1', password: 'secret' } }, { instance_id: 'two', widget_type: 'vendor.widget', settings: { token: 'secret' } }], layouts_by_cols: { 1: [{ i: 'one', x: 0, y: 0, w: 1, h: 4, mobile_height_explicit: true }, { i: 'two', x: 0, y: 4, w: 1, h: 4 }] } } };
  const workflows = { workflows: [{ id: 'w', name: 'Morning', enabled: true, source_code: 'secret', definition: { nodes: [{ id: 'trigger', kind: 'trigger.schedule', data: { cron: '0 0 7 * * *' } }, { id: 'action', kind: 'action.send_command', data: { args: { token: 'secret' } } }] } }] };
  const cleanDashboard = sanitizeOfflineDomain('dashboard', dashboard) as any;
  const cleanWorkflows = sanitizeOfflineDomain('automations', workflows) as any;
  expect(JSON.stringify([cleanDashboard, cleanWorkflows])).not.toContain('secret');
  expect(cleanDashboard.offline_omitted_widgets).toBe(1);
  expect(cleanDashboard.doc.layouts_by_cols['1']).toEqual([expect.objectContaining({ i: 'one', h: 4, mobile_height_explicit: true })]);
  expect(toMobileAutomation(cleanWorkflows.workflows[0]).triggerSummaries).toEqual(['Every day at 07:00']);
  expect(() => sanitizeOfflineDomain('rooms', [{ id: 'r', meta: { map: { points: [{ x: 'bad', y: 1 }] } } }])).toThrow('geometry');
});

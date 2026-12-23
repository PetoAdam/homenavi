// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBrowserDemo } from './browserDemo';
import { createDemoClient } from './demoClient';
import { validateWorkflow } from './workflowEdit';

afterEach(() => vi.useRealTimers());

describe('browser demo', () => {
  it('creates a four-column dashboard with Spotify and preserves dashboard edits', async () => {
    const demo = createBrowserDemo();
    const [first, concurrent] = await Promise.all([
      demo.request('GET', '/api/dashboard/me'),
      demo.request('GET', '/api/dashboard/me'),
    ]);
    expect(first.data.layout_version).toBe(concurrent.data.layout_version);
    const layout = first.data.doc.layouts_by_cols['4'];
    const top = layout.filter((item) => item.y === 0);
    expect(top.map((item) => [item.x, item.w])).toEqual([[0, 1], [1, 1], [2, 2]]);
    expect(layout.find((item) => item.i === 'spotify-demo')).toMatchObject({ x: 2, w: 1 });
    expect(layout.find((item) => item.i === 'group-1')).toMatchObject({ y: 5, h: 5 });
    expect(layout.find((item) => item.i === 'thermostat')).toMatchObject({ y: 5, h: 5 });
    expect(first.data.doc.items.find((item) => item.instance_id === 'group-1').settings.fields_layout).toBe('list');
    expect(first.data.doc.items.filter((item) => item.widget_type === 'homenavi.device.graph')).toHaveLength(1);
    expect(first.data.doc.items.find((item) => item.instance_id === 'dining').settings.fields_layout).toBe('list');
    expect(layout.find((item) => item.i === 'office')).toMatchObject({ x: 0, y: 15 });
    expect(layout.find((item) => item.i === 'energy')).toMatchObject({ x: 1, y: 15 });
    const doc = structuredClone(first.data.doc);
    doc.items = doc.items.filter((item) => item.instance_id !== 'spotify-demo');
    const saved = await demo.request('PUT', '/api/dashboard/me', { layout_version: first.data.layout_version, doc });
    expect(saved.success).toBe(true);
    expect((await demo.request('GET', '/api/dashboard/me')).data.doc.items.some((item) => item.instance_id === 'spotify-demo')).toBe(false);
    expect((await demo.request('PUT', '/api/dashboard/me', { layout_version: first.data.layout_version, doc })).status).toBe(409);
  });

  it('delivers simulated device commands and rejects unavailable or unsupported operations', async () => {
    vi.useFakeTimers();
    const demo = createBrowserDemo();
    const received = vi.fn();
    const unsubscribe = demo.mqtt.subscribe('homenavi/hdp/device/state/#', received);
    const id = 'zigbee/0x00124b0000000001';
    const result = await demo.request('POST', `/api/hdp/devices/${id}/commands`, { state: { on: false }, correlation_id: 'test' });
    expect(result.success).toBe(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(received).toHaveBeenCalledOnce();
    expect(JSON.parse(received.mock.calls[0][0].payloadString)).toMatchObject({ device_id: id, state: { on: false }, corr: 'test' });
    expect((await demo.request('POST', '/api/hdp/devices/wifi/living-speaker/commands', { state: { on: true } })).success).toBe(false);
    expect((await demo.request('POST', '/api/unknown')).status).toBe(501);
    expect(await demo.request('POST', '/integrations/install', { id: 'connector' })).toMatchObject({
      success: false, status: 403, error: 'Integration installation is unavailable in the browser demo.',
    });
    unsubscribe();
  });

  it('simulates pairing progress without adding a device and supports cancellation', async () => {
    vi.useFakeTimers();
    const demo = createBrowserDemo();
    const originalDevices = (await demo.client.listDevices()).data;
    const progress = vi.fn();
    const unsubscribe = demo.mqtt.subscribe('homenavi/hdp/pairing/progress/#', progress);
    expect((await demo.request('GET', '/api/hdp/pairing-config')).data[0]).toMatchObject({ protocol: 'demo', supported: true });
    expect((await demo.request('POST', '/api/hdp/pairings', { protocol: 'demo' })).status).toBe(201);
    expect((await demo.request('POST', '/api/hdp/pairings', { protocol: 'demo' })).status).toBe(409);
    await vi.advanceTimersByTimeAsync(4200);
    expect(progress.mock.calls.map(([event]) => JSON.parse(event.payloadString).status)).toEqual(['device_detected', 'interviewing', 'completed']);
    expect((await demo.request('GET', '/api/hdp/pairings')).data[0]).toMatchObject({ status: 'completed', active: false, added_devices: [] });
    expect((await demo.client.listDevices()).data).toEqual(originalDevices);
    expect((await demo.request('POST', '/api/hdp/pairings', { protocol: 'demo' })).status).toBe(201);
    expect((await demo.request('DELETE', '/api/hdp/pairings?protocol=demo')).success).toBe(true);
    await vi.advanceTimersByTimeAsync(4200);
    expect((await demo.request('GET', '/api/hdp/pairings')).data[0].status).toBe('stopped');
    unsubscribe();
  });

  it('provides editable multi-step demo automations', async () => {
    const demo = createBrowserDemo();
    const workflows = (await demo.client.listWorkflows()).data.workflows;
    expect(workflows).toHaveLength(3);
    for (const workflow of workflows) {
      expect(workflow.definition.nodes.length).toBeGreaterThanOrEqual(4);
      expect(() => validateWorkflow(workflow.definition)).not.toThrow();
      expect((await demo.client.updateWorkflow(workflow.id, workflow.definition)).success).toBe(true);
    }
    expect((await demo.client.runWorkflow('wf-away')).success).toBe(true);
  });

  it('expands only the browser home and resets its thermostat and inventory', async () => {
    vi.useFakeTimers();
    const demo = createBrowserDemo();
    const mobile = createDemoClient();
    expect((await mobile.listErsRooms()).data).toHaveLength(3);
    expect((await mobile.listDevices()).data).toHaveLength(6);
    expect((await demo.client.listErsRooms()).data).toHaveLength(9);
    const mapDevices = (await demo.client.listErsDevices()).data;
    for (const [first, second] of [['ers-desk', 'ers-office-strip'], ['ers-bedside-left', 'ers-bedside-right'], ['ers-hallway-light', 'ers-thermostat']]) {
      const positions = [first, second].map((id) => mapDevices.find((device) => device.id === id).meta.map.y);
      expect(Math.abs(positions[0] - positions[1])).toBeGreaterThanOrEqual(65);
    }
    expect((await demo.client.listDevices()).data).toHaveLength(19);
    expect((await demo.client.listErsGroups()).data).toHaveLength(5);
    const devices = (await demo.client.listDevices()).data;
    const livingLights = devices.filter((item) => ['zigbee/0x00124b0000000001', 'zigbee/0x00124b0000000005'].includes(item.device_id));
    expect(livingLights.map(({ state }) => ({ on: state.on, brightness: state.brightness }))).toEqual([
      { on: true, brightness: 190 }, { on: true, brightness: 190 },
    ]);
    expect((await mobile.listDevices()).data.find((item) => item.device_id === 'zigbee/0x00124b0000000005').state).toMatchObject({ on: false, brightness: 100 });
    const thermostat = (await demo.client.listDevices()).data.find((item) => item.device_id === 'demo/thermostat');
    expect(thermostat.inputs.map((input) => input.property)).toContain('target_temperature');
    const history = (await demo.client.listStatePoints('demo/terrace-climate', {})).data.points;
    expect(new Set(history.map((point) => point.payload.state.temperature)).size).toBeGreaterThan(1);
    expect((await demo.request('POST', '/api/hdp/devices/demo/thermostat/commands', { state: { target_temperature: 23 } })).success).toBe(true);
    await vi.advanceTimersByTimeAsync(500);
    expect((await demo.client.listDevices()).data.find((item) => item.device_id === 'demo/thermostat').state.target_temperature).toBe(23);
    demo.client.reset();
    expect((await demo.client.listDevices()).data.find((item) => item.device_id === 'demo/thermostat').state.target_temperature).toBe(21.5);
    expect((await demo.client.listErsRooms()).data).toHaveLength(9);
  });
});

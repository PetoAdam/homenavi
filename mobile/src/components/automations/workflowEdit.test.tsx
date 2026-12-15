import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { WorkflowView } from './WorkflowView';
import { updateConfiguration } from './WorkflowNodeSheet';
import { addConnection, assertPreservable, removeConnection, replaceNodeData, saveWorkflow, WorkflowClient } from './workflowEdit';
import { createDemoClient } from '@/demo/demoClient';
import { createHomenaviClient } from '@/shared/core';

const definition = {
  version: 'automation',
  nodes: [
    { id: 'start', kind: 'trigger.manual', x: -40.5, y: 9 },
    { id: 'if', kind: 'logic.if', x: 200, y: 80, data: { path: 'state.on', op: 'eq', value: true, extra: { untouched: 0 }, ui: { value_text: 'true', other: 'kept' } } },
    { id: 'wait', kind: 'logic.sleep', x: 400, y: -7, data: { duration_sec: 5 } },
  ],
  edges: [{ from: 'start', to: 'if' }],
};

test('preserves positions and unknown data while keeping web editor metadata in sync', () => {
  const node = { ...definition.nodes[1], data: definition.nodes[1].data };
  const data = updateConfiguration(node, { value: 'false' }, ['value']);
  const next = replaceNodeData(definition, 'if', data);
  expect(next.nodes[1]).toEqual({ ...node, data: { ...node.data, value: false, ui: { value_text: 'false', other: 'kept' } } });
  expect(definition.nodes[1].data?.value).toBe(true);
  expect(updateConfiguration({ id: 's', kind: 'trigger.schedule', x: 0, y: 0, data: { cron: 'old', ui: { schedule_mode: 'simple', keep: 3 } } }, { cron: '0 0 8 * * *' }, ['cron'])).toEqual({ cron: '0 0 8 * * *', ui: { schedule_mode: 'cron', keep: 3 } });
  expect(() => updateConfiguration(node, { value: '{' }, ['value'])).toThrow('valid JSON');
  expect(() => updateConfiguration({ id: 'x', kind: 'logic.for', x: 0, y: 0, data: {} }, { count: '-1' }, ['count'])).toThrow('non-negative');
});

test('connection editing respects branch order and rejects invalid links', () => {
  const linked = addConnection(definition, 'if', 'wait');
  expect(linked.edges).toEqual([...definition.edges, { from: 'if', to: 'wait' }]);
  expect(removeConnection(linked, 0).edges).toEqual([{ from: 'if', to: 'wait' }]);
  expect(() => addConnection(linked, 'if', 'wait')).toThrow('already connected');
  expect(() => addConnection(linked, 'wait', 'if')).toThrow('cycle');
  expect(() => addConnection(linked, 'wait', 'start')).toThrow('Triggers');
  expect(() => addConnection(linked, 'wait', 'wait')).toThrow('itself');
});

test('refuses fields the backend would drop including email payload extensions', () => {
  expect(() => assertPreservable({ ...definition, extra: true })).toThrow('unsupported workflow fields');
  expect(() => assertPreservable({ ...definition, edges: [{ from: 'start', to: 'if', custom: 1 }] })).toThrow('connection fields');
  expect(() => assertPreservable({ ...definition, nodes: [...definition.nodes, { id: 'email', kind: 'action.notify_email', x: 0, y: 0, data: { subject: 'hi', extra: 1 } }] })).toThrow('unsupported email fields');
  expect(() => assertPreservable(definition)).not.toThrow();
});

test('checks current definition and propagates save and conflict errors', async () => {
  const next = addConnection(definition, 'if', 'wait');
  const client = {
    getWorkflow: jest.fn<WorkflowClient['getWorkflow']>().mockResolvedValue({ success: true, status: 200, data: { definition } }),
    updateWorkflow: jest.fn<WorkflowClient['updateWorkflow']>().mockResolvedValue({ success: true, status: 200, data: { definition: next } }),
  };
  await expect(saveWorkflow(client, 'a/b', definition, next)).resolves.toEqual(next);
  expect(client.updateWorkflow).toHaveBeenCalledWith('a/b', next);
  client.getWorkflow.mockResolvedValueOnce({ success: true, status: 200, data: { definition: next } });
  client.updateWorkflow.mockClear();
  await expect(saveWorkflow(client, 'a', definition, next)).rejects.toThrow('changed on the server');
  expect(client.updateWorkflow).not.toHaveBeenCalled();
  client.updateWorkflow.mockResolvedValueOnce({ success: false, status: 400, error: 'invalid node' });
  await expect(saveWorkflow(client, 'a', definition, next)).rejects.toThrow('invalid node');
  client.getWorkflow.mockResolvedValueOnce({ success: false, status: 0, error: 'offline' });
  await expect(saveWorkflow(client, 'a', definition, next)).rejects.toThrow('offline');
});

test('real and demo clients get and update workflow definitions', async () => {
  const fetchImpl = jest.fn<typeof fetch>().mockResolvedValue({ ok: true, status: 200, text: async () => JSON.stringify({ definition }) } as Response);
  const real = createHomenaviClient({ baseUrl: 'https://home.test', fetchImpl: fetchImpl as unknown as typeof fetch });
  await real.getWorkflow('a/b');
  await real.updateWorkflow('a/b', definition);
  expect(fetchImpl.mock.calls[0][0]).toBe('https://home.test/api/automation/workflows/a%2Fb');
  expect(fetchImpl.mock.calls[1][1]).toMatchObject({ method: 'PUT', body: JSON.stringify({ definition }) });
  const demo = createDemoClient();
  const before = await demo.getWorkflow('wf-morning');
  const changed = { ...before.data.definition, nodes: before.data.definition.nodes.map((node: any) => node.id === 'schedule' ? { ...node, data: { ...node.data, cron: '0 0 8 * * *' } } : node) };
  expect((await demo.updateWorkflow('wf-morning', changed)).success).toBe(true);
  expect((await demo.getWorkflow('wf-morning')).data.definition).toEqual(changed);
  expect((await demo.updateWorkflow('wf-morning', { ...changed, nodes: [] })).status).toBe(400);
  expect((await demo.getWorkflow('missing')).status).toBe(404);
});

test('edits in nested sheet, connects by tap and persists the drawn line', async () => {
  const client = {
    getWorkflow: jest.fn<WorkflowClient['getWorkflow']>().mockResolvedValue({ success: true, status: 200, data: { definition } }),
    updateWorkflow: jest.fn<WorkflowClient['updateWorkflow']>().mockImplementation(async (_id: string, value: unknown) => ({ success: true, status: 200, data: { definition: value } })),
  };
  const metrics = { frame: { x: 0, y: 0, width: 844, height: 390 }, insets: { top: 0, left: 20, right: 20, bottom: 0 } };
  await render(<SafeAreaProvider initialMetrics={metrics}><WorkflowView visible name="Test" workflowId="id" definition={definition} onClose={() => {}} client={client} /></SafeAreaProvider>);
  await fireEvent.press(screen.getByLabelText('If, node if'));
  expect(screen.getByText('Configure step')).toBeTruthy();
  expect(screen.getByTestId('sheet-content')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Path'), 'state.motion');
  await fireEvent.press(screen.getByText('Apply configuration'));
  await fireEvent.press(screen.getByLabelText('If, node if'));
  expect(screen.getByLabelText('Path').props.value).toBe('state.motion');
  await fireEvent.press(screen.getByText('Connect to another step'));
  await fireEvent.press(screen.getByLabelText('Wait, node wait'));
  expect(screen.getByTestId('workflow-edge-if->wait#1')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Save workflow'));
  await waitFor(() => expect(client.updateWorkflow).toHaveBeenCalledTimes(1));
  const payload = client.updateWorkflow.mock.calls[0][1] as typeof definition;
  expect(payload.nodes[1]).toMatchObject({ x: 200, y: 80, data: { path: 'state.motion', extra: { untouched: 0 } } });
  expect(payload.edges[1]).toEqual({ from: 'if', to: 'wait' });
});

test('conflict keeps the local draft and does not send an update', async () => {
  const client = {
    getWorkflow: jest.fn<WorkflowClient['getWorkflow']>().mockResolvedValue({ success: true, status: 200, data: { definition: addConnection(definition, 'if', 'wait') } }),
    updateWorkflow: jest.fn<WorkflowClient['updateWorkflow']>(),
  };
  const metrics = { frame: { x: 0, y: 0, width: 844, height: 390 }, insets: { top: 0, left: 20, right: 20, bottom: 0 } };
  await render(<SafeAreaProvider initialMetrics={metrics}><WorkflowView visible name="Test" workflowId="id" definition={definition} onClose={() => {}} client={client} /></SafeAreaProvider>);
  await fireEvent.press(screen.getByLabelText('Wait, node wait'));
  await fireEvent.changeText(screen.getByLabelText('Duration seconds'), '9');
  await fireEvent.press(screen.getByText('Apply configuration'));
  await fireEvent.press(screen.getByLabelText('Save workflow'));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/changed on the server/));
  expect(client.updateWorkflow).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText('Wait, node wait'));
  expect(screen.getByLabelText('Duration seconds').props.value).toBe('9');
});

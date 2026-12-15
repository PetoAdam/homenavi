import { expect, test } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { WorkflowView } from './WorkflowView';
import { readWorkflowGraph, workflowFields } from './workflowGraph';

const metrics = { frame: { x: 0, y: 0, width: 844, height: 390 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const definition = {
  version: 'automation',
  nodes: [
    { id: 'start', kind: 'trigger.manual', x: -40, y: -50 },
    { id: 'condition', kind: 'logic.if', x: 220, y: 180, data: { path: 'state.on', op: 'eq', value: true, ui: { value_text: 'ignored' } } },
    { id: 'yes', kind: 'action.send_command', x: 500, y: 600, data: { command: 'set_state' } },
    { id: 'no', kind: 'logic.sleep', x: 500, y: 800, data: { duration_sec: 5 } },
  ],
  edges: [{ from: 'start', to: 'condition' }, { from: 'condition', to: 'yes' }, { from: 'condition', to: 'no' }],
};

test('reads graph JSON and preserves edge order for branches', () => {
  const graph = readWorkflowGraph(JSON.stringify(definition));
  expect(graph.nodes[0]).toMatchObject({ id: 'start', x: -40, y: -50 });
  expect(graph.edges.map((edge) => edge.label)).toEqual(['', 'Then', 'Else']);
  const loop = { version: 'automation', nodes: [{ id: 'start', kind: 'trigger.manual', x: 0, y: -90 }, { id: 'loop', kind: 'logic.for', x: 0, y: 0 }, { id: 'a', kind: 'logic.sleep', x: 0, y: 90 }, { id: 'b', kind: 'logic.sleep', x: 0, y: 180 }, { id: 'c', kind: 'logic.sleep', x: 0, y: 270 }], edges: [{ from: 'start', to: 'loop' }, { from: 'loop', to: 'a' }, { from: 'a', to: 'b' }, { from: 'loop', to: 'b' }, { from: 'loop', to: 'c' }] };
  expect(readWorkflowGraph(loop).edges.map((edge) => edge.label)).toEqual(['', 'Body', '', 'After', 'Unused']);
  expect(readWorkflowGraph({ ...definition, nodes: [...definition.nodes, { id: 'extra', kind: 'logic.sleep', x: 600, y: 900 }], edges: [...definition.edges, { from: 'condition', to: 'extra' }] }).edges.map((edge) => edge.label)).toEqual(['', 'Then', 'Else', 'Unused']);
  expect(readWorkflowGraph({ version: 'automation', nodes: [definition.nodes[0]], edges: null })).toMatchObject({ valid: true, edges: [] });
  expect(readWorkflowGraph('{bad').valid).toBe(false);
});

test('rejects malformed or partial graphs rather than inventing positions or branch labels', () => {
  const invalidDefinitions = [
    { ...definition, version: 'other' },
    { ...definition, nodes: [...definition.nodes, definition.nodes[0]] },
    { ...definition, nodes: [{ ...definition.nodes[0], x: undefined }] },
    { ...definition, nodes: [{ ...definition.nodes[0], y: Infinity }] },
    { ...definition, edges: [{ from: 'condition', to: 'missing' }, ...definition.edges] },
    { ...definition, edges: [{ from: 'start', to: 'start' }] },
    { ...definition, edges: [...definition.edges, { from: 'yes', to: 'condition' }] },
    { ...definition, nodes: definition.nodes.slice(1), edges: [] },
  ];
  invalidDefinitions.forEach((value) => expect(readWorkflowGraph(value)).toEqual({ nodes: [], edges: [], valid: false }));
});

test('opens a scrollable graph, shows real node configuration and returns to graph', async () => {
  await render(<SafeAreaProvider initialMetrics={metrics}><WorkflowView name="Morning" definition={definition} visible onClose={() => {}} /></SafeAreaProvider>);
  expect(screen.getByText('Read-only workflow')).toBeTruthy();
  expect(screen.getByTestId('workflow-canvas').props.style.height).toBeGreaterThan(800);
  expect(screen.getByLabelText('Manual trigger, node start').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ left: 32, top: 32 })]));
  expect(screen.getByLabelText('If, node condition').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ left: 292, top: 262 })]));
  expect(screen.getByTestId('workflow-edge-start->condition#0').props.d).toBe('M 222 52 C 257 52, 257 282, 292 282');
  expect(screen.getByTestId('workflow-edge-label-condition->yes#1')).toBeTruthy();
  expect(screen.getByTestId('workflow-edge-label-condition->no#2')).toBeTruthy();
  expect(within(screen.getByLabelText('Manual trigger, node start')).getByText('Trigger')).toBeTruthy();
  expect(within(screen.getByLabelText('Manual trigger, node start')).getByText('Starts when run manually')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('If, node condition'));
  expect(screen.getByText('state.on')).toBeTruthy();
  expect(screen.queryByText(/value_text/)).toBeNull();
  expect(screen.getByText('condition (Then) → yes')).toBeTruthy();
  expect(screen.getByText('condition (Else) → no')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Back to workflow'));
  expect(screen.getByLabelText('Device command, node yes')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Zoom out'));
  expect(screen.getByText('75%')).toBeTruthy();
  expect(screen.getByLabelText('If, node condition').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ left: 219, top: 196.5 })]));
  expect(definition.nodes[1]).toMatchObject({ x: 220, y: 180 });
});

test('uses web workflow descriptions and resolved device names', async () => {
  const workflow = {
    version: 'automation',
    nodes: [
      { id: 'start', kind: 'trigger.manual', x: 10, y: 20 },
      { id: 'action', kind: 'action.send_command', x: 300, y: 20, data: { targets: { type: 'device', ids: ['lamp'] }, command: 'set_state', capability_commands: [{ property: 'brightness', value: 65 }] } },
    ],
    edges: [{ from: 'start', to: 'action' }],
  };
  await render(<SafeAreaProvider initialMetrics={metrics}><WorkflowView name="Lights" definition={workflow} visible onClose={() => {}} deviceNames={new Map([['lamp', 'Kitchen lamp']])} /></SafeAreaProvider>);
  const node = screen.getByLabelText('Device command, node action');
  expect(within(node).getByText('Action')).toBeTruthy();
  expect(within(node).getByText('Set device state')).toBeTruthy();
  expect(within(node).getByText('For Kitchen lamp, set brightness to 65')).toBeTruthy();
  expect(node.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ left: 322, top: 32 })]));
});

test('centering a wide canvas preserves the relative saved positions', async () => {
  await render(<SafeAreaProvider initialMetrics={metrics}><WorkflowView name="Morning" definition={definition} visible onClose={() => {}} /></SafeAreaProvider>);
  await fireEvent(screen.getByTestId('workflow-viewport'), 'layout', { nativeEvent: { layout: { width: 1100, height: 1400 } } });
  const first = StyleSheet.flatten(screen.getByLabelText('Manual trigger, node start').props.style);
  const second = StyleSheet.flatten(screen.getByLabelText('If, node condition').props.style);
  expect(screen.getByText('125%')).toBeTruthy();
  expect(second.left - first.left).toBe(260 * 1.25);
  expect(second.top - first.top).toBe(230 * 1.25);
});

test('distinguishes empty and unavailable graphs', async () => {
  const view = await render(<SafeAreaProvider initialMetrics={metrics}><WorkflowView name="Empty" definition={{ version: 'automation', nodes: [], edges: [] }} visible onClose={() => {}} /></SafeAreaProvider>);
  expect(screen.getByText('This workflow has no nodes.')).toBeTruthy();
  await view.rerender(<SafeAreaProvider initialMetrics={metrics}><WorkflowView name="Invalid" definition="{" visible onClose={() => {}} /></SafeAreaProvider>);
  expect(screen.getByText('Workflow graph is unavailable or invalid.')).toBeTruthy();
});

test('shows non-object node configuration instead of claiming there is none', async () => {
  const workflow = { version: 'automation', nodes: [{ id: 'manual', kind: 'trigger.manual', x: 0, y: 0, data: 'custom' }], edges: [] };
  await render(<SafeAreaProvider initialMetrics={metrics}><WorkflowView name="Manual" definition={workflow} visible onClose={() => {}} /></SafeAreaProvider>);
  await fireEvent.press(screen.getByLabelText('Manual trigger, node manual'));
  expect(screen.getByText('custom')).toBeTruthy();
});

test('formats nested node settings without losing false, zero or empty collections', () => {
  expect(workflowFields({ enabled: false, delay: 0, targets: { ids: ['lamp', 'plug'] }, filters: [], ui: { hidden: true } })).toEqual([
    { label: 'Enabled', value: 'false' },
    { label: 'Delay', value: '0' },
    { label: 'Targets · Ids · 1', value: 'lamp' },
    { label: 'Targets · Ids · 2', value: 'plug' },
    { label: 'Filters', value: '[]' },
  ]);
});

import { expect, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { buildDefinitionFromEditor, parseWorkflowIntoEditor } from '../../../../frontend/src/components/Automation/definition';
import { WorkflowView } from './WorkflowView';
import { updateConfiguration } from './WorkflowNodeSheet';

const command = {
  id: 'command', kind: 'action.send_command', x: -7.5, y: 120,
  data: {
    targets: { type: 'device', ids: ['lamp'] }, command: 'set_state',
    capability_id: 'dimmer', capability_property: 'brightness', capability_value: 65,
    capability_commands: [{ id: 'dimmer', property: 'brightness', value: 65, extension: 'kept' }, { id: 'power', property: 'on', value: true }],
    args: { brightness: 65, on: true }, ui: { args_mode: 'builder', custom: 'kept' }, custom_payload: { future: 0 },
  },
};

test('capability value updates the real command, web metadata and only the matching capability', () => {
  const updated = updateConfiguration(command, { capability_value: '42' }, ['capability_value']);
  expect(updated).toMatchObject({
    capability_id: 'dimmer', capability_value: 42, capability_property: 'brightness',
    capability_commands: [{ id: 'dimmer', property: 'brightness', value: 42, extension: 'kept' }, { id: 'power', property: 'on', value: true }],
    args: { brightness: 42, on: true }, custom_payload: { future: 0 }, ui: { args_mode: 'json', custom: 'kept' },
  });
  const definition = { version: 'automation', nodes: [{ id: 'manual', kind: 'trigger.manual', x: 0, y: 0, data: {} }, { ...command, data: updated }], edges: [{ from: 'manual', to: 'command' }] };
  const webRoundTrip = buildDefinitionFromEditor(parseWorkflowIntoEditor({ name: 'Test', definition }));
  expect(webRoundTrip.nodes[1].data.args).toEqual({ brightness: 42, on: true });
  expect(webRoundTrip.nodes[1].data.capability_commands).toEqual(updated.capability_commands);
  expect(command.data.args.brightness).toBe(65);
});

test('blocks unsafe capability changes and preserves JSON argument keys across a web save', () => {
  expect(() => updateConfiguration(command, { capability_id: 'other' }, ['capability_id'])).toThrow('web editor');
  expect(() => updateConfiguration(command, { args: '{"brightness":10}' }, ['args'])).toThrow('capability value');
  expect(() => updateConfiguration({ ...command, data: { ...command.data, args: { brightness: 3 } } }, { capability_value: '42' }, ['capability_value'])).toThrow('do not agree');
  const plain = { ...command, data: { targets: { type: 'device', ids: ['lamp'] }, command: 'custom', args: {} } };
  const updated = updateConfiguration(plain, { args: '{"command":"literal","args":1}' }, ['args']);
  const definition = { version: 'automation', nodes: [{ id: 'manual', kind: 'trigger.manual', x: 0, y: 0, data: {} }, { ...plain, data: updated }], edges: [{ from: 'manual', to: 'command' }] };
  const webRoundTrip = buildDefinitionFromEditor(parseWorkflowIntoEditor({ name: 'Test', definition }));
  expect(webRoundTrip.nodes[1].data).toMatchObject({ command: 'custom', args: { command: 'literal', args: 1 } });
});

test('switches to a verified web capability while keeping command metadata consistent', () => {
  const capability = { id: 'color', property: 'color_temp', label: 'Color temperature', type: 'numeric', readable: true, writable: true, min: 100, max: 500, unit: '', enumValues: [] };
  const single = { ...command, data: { ...command.data, capability_commands: [command.data.capability_commands[0]] } };
  const updated = updateConfiguration(single, { capability_id: 'color', capability_value: '300' }, ['capability_id', 'capability_value'], capability);
  expect(updated).toMatchObject({ capability_id: 'color', capability_property: 'color_temp', capability_value: 300, args: { color_temp: 300, on: true }, capability_commands: [{ id: 'color', property: 'color_temp', value: 300 }] });
  expect(() => updateConfiguration(single, { capability_id: 'color', capability_value: '900' }, ['capability_id', 'capability_value'], capability)).toThrow('does not match');
  expect(() => updateConfiguration(command, { capability_id: 'color', capability_value: '300' }, ['capability_id', 'capability_value'], capability)).toThrow('multiple');
});

test('shows capability values and additional existing settings in the node sheet', async () => {
  const metrics = { frame: { x: 0, y: 0, width: 844, height: 390 }, insets: { top: 0, left: 0, right: 59, bottom: 21 } };
  const definition = { version: 'automation', nodes: [{ id: 'manual', kind: 'trigger.manual', x: 0, y: 0 }, command], edges: [] };
  const client = { getWorkflow: async () => ({ success: true, status: 200, data: { definition } }), updateWorkflow: async () => ({ success: true, status: 200, data: { definition } }) };
  await render(<SafeAreaProvider initialMetrics={metrics}><WorkflowView visible name="Test" workflowId="id" definition={definition} onClose={() => {}} client={client} /></SafeAreaProvider>);
  await fireEvent.press(screen.getByLabelText('Device command, node command'));
  expect(screen.getByLabelText('Capability ID')).toHaveTextContent('dimmer');
  expect(screen.getByLabelText('Capability value (JSON)').props.value).toBe('65');
  await fireEvent.press(screen.getByLabelText('Advanced settings'));
  expect(screen.getByText('capability_commands')).toBeTruthy();
  expect(screen.getByText('capability_property')).toBeTruthy();
  expect(screen.getByText('custom_payload')).toBeTruthy();
});

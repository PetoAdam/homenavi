import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Chip, Icon } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { colors, spacing } from '@/theme/tokens';
import { WorkflowEdge, WorkflowNode, workflowFields, workflowNodeTitle } from './workflowGraph';
import { confirmWorkflow } from './workflowConfirm';
import { BooleanControl, CapabilityValueControl, configInputStyle, OperatorControl, ScheduleControl, TargetControl, ValueControl } from './WorkflowConfigControls';
import { compatibleCapabilities, isCapabilityValueValid, operatorsForCapability } from '@/shared/core';

type Field = { key: string; label: string; type?: 'json' | 'number' | 'integer' };
const FIELDS: Record<string, Field[]> = {
  'trigger.manual': [],
  'trigger.schedule': [{ key: 'cron', label: 'Cron (six fields)' }, { key: 'cooldown_sec', label: 'Cooldown seconds', type: 'integer' }],
  'trigger.device_state': [{ key: 'targets', label: 'Targets (JSON)', type: 'json' }, { key: 'capability_id', label: 'Capability ID' }, { key: 'key', label: 'State key' }, { key: 'op', label: 'Operator' }, { key: 'value', label: 'Value (JSON)', type: 'json' }, { key: 'cooldown_sec', label: 'Cooldown seconds', type: 'integer' }, { key: 'ignore_retained', label: 'Ignore retained (JSON boolean)', type: 'json' }],
  'action.send_command': [{ key: 'targets', label: 'Targets (JSON)', type: 'json' }, { key: 'command', label: 'Command' }, { key: 'capability_id', label: 'Capability ID' }, { key: 'capability_value', label: 'Capability value (JSON)', type: 'json' }, { key: 'args', label: 'Arguments (JSON object)', type: 'json' }, { key: 'wait_for_result', label: 'Wait for result (JSON boolean)', type: 'json' }, { key: 'result_timeout_sec', label: 'Result timeout seconds', type: 'integer' }],
  'action.integration': [{ key: 'integration_id', label: 'Integration ID' }, { key: 'action_id', label: 'Action ID' }, { key: 'input', label: 'Input (JSON object)', type: 'json' }, { key: 'timeout_sec', label: 'Timeout seconds', type: 'integer' }],
  'action.notify_email': [{ key: 'user_ids', label: 'User IDs (JSON array)', type: 'json' }, { key: 'target_roles', label: 'Target roles (JSON array)', type: 'json' }, { key: 'subject', label: 'Subject' }, { key: 'message', label: 'Message' }],
  'logic.if': [{ key: 'path', label: 'Path' }, { key: 'op', label: 'Operator' }, { key: 'value', label: 'Value (JSON)', type: 'json' }],
  'logic.for': [{ key: 'count', label: 'Iterations', type: 'integer' }],
  'logic.sleep': [{ key: 'duration_sec', label: 'Duration seconds', type: 'number' }],
};

const isRecord = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);

type Capability = { id: string; property: string; label: string; type: string; writable: boolean; readable: boolean; min: number | null; max: number | null; unit: string; enumValues: string[] };

export function updateConfiguration(node: WorkflowNode, values: Record<string, string>, changed: string[], capability?: Capability): Record<string, unknown> {
  if (node.data != null && !isRecord(node.data)) throw new Error('This configuration is not an object and cannot be edited safely.');
  const data = { ...(node.data || {}) } as Record<string, any>;
  const original = isRecord(node.data) ? node.data : {};
  const fields = FIELDS[node.kind.toLowerCase()];
  if (!fields) throw new Error('This node type cannot be edited.');
  for (const field of fields.filter((item) => changed.includes(item.key))) {
    const raw = values[field.key] ?? '';
    if (field.type === 'json') {
      if (!raw.trim()) { delete data[field.key]; continue; }
      try { data[field.key] = JSON.parse(raw); } catch { throw new Error(`${field.label} must be valid JSON.`); }
      const value = data[field.key];
      if (['targets', 'args', 'input'].includes(field.key) && !isRecord(value)) throw new Error(`${field.label} must be an object.`);
      if (['user_ids', 'target_roles'].includes(field.key) && (!Array.isArray(value) || value.some((v) => typeof v !== 'string'))) throw new Error(`${field.label} must be an array of strings.`);
      if (['ignore_retained', 'wait_for_result'].includes(field.key) && typeof value !== 'boolean') throw new Error(`${field.label} must be true or false.`);
    } else if (field.type === 'number' || field.type === 'integer') {
      if (!raw.trim()) { delete data[field.key]; continue; }
      const number = Number(raw);
      if (!Number.isFinite(number) || number < 0 || (field.type === 'integer' && !Number.isInteger(number))) throw new Error(`${field.label} must be a non-negative ${field.type}.`);
      data[field.key] = number;
    } else {
      data[field.key] = raw;
    }
  }
  const kind = node.kind.toLowerCase();
  if (['action.send_command', 'trigger.device_state'].includes(kind) && changed.includes('targets') && original.capability_id && !capability && JSON.stringify(data.targets) !== JSON.stringify(original.targets)) throw new Error('Select a compatible capability for the new target.');
  if (capability) {
    if (data.ui != null && !isRecord(data.ui)) throw new Error('Unsupported UI metadata cannot be safely updated.');
    if (changed.includes('args')) throw new Error('Edit arguments separately from changing a capability.');
    const nextValue = kind === 'action.send_command' ? data.capability_value : data.value;
    if (nextValue !== undefined && !isCapabilityValueValid(nextValue, capability)) throw new Error('Value does not match the selected capability.');
    if (kind === 'action.send_command') {
      if (!capability.writable || (data.command && data.command !== 'set_state')) throw new Error('Choose a writable capability for a set_state command.');
      if (Array.isArray(original.capability_commands) && original.capability_commands.length > 1) throw new Error('Edit multiple capability commands in the web editor.');
      if (original.args != null && !isRecord(original.args)) throw new Error('Command arguments cannot be safely updated.');
      const args = { ...(original.args || {}) };
      if (original.capability_id) {
        const oldProperty = original.capability_property || original.capability_id;
        if (JSON.stringify(args[oldProperty]) !== JSON.stringify(original.capability_value)) throw new Error('Capability metadata and arguments do not agree. Use the web editor.');
        delete args[oldProperty];
      } else if (Object.keys(args).length) throw new Error('Existing command arguments must be edited in the web editor before choosing a capability.');
      if (data.capability_value === undefined) throw new Error('Capability value is required.');
      args[capability.property] = data.capability_value;
      data.args = args;
      data.command = 'set_state';
      data.capability_commands = [{ ...(Array.isArray(original.capability_commands) ? original.capability_commands[0] : {}), id: capability.id, property: capability.property, value: data.capability_value }];
      data.ui = { ...(data.ui || {}), args_mode: 'json', args_text: JSON.stringify({ command: 'set_state', args }) };
    } else {
      if (!capability.readable) throw new Error('Choose a readable capability.');
      if (Array.isArray(original.conditions) && original.conditions.length) throw new Error('Edit this trigger’s conditions in the web editor.');
      data.key = capability.property;
    }
    data.capability_id = capability.id;
    data.capability_property = capability.property;
  }
  if (kind === 'action.send_command') {
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    if (!capability && changed.includes('capability_id') && data.capability_id !== original.capability_id) throw new Error('Choose a different capability in the web editor; its property cannot be inferred safely.');
    if (changed.includes('command') && original.capability_id && data.command !== 'set_state') throw new Error('Capability commands require set_state.');
    if (changed.includes('args') && !same(data.args, original.args) && (original.capability_id || original.capability_commands)) throw new Error('Edit the capability value instead of arguments, or use the web editor for multiple capabilities.');
    if (!capability && changed.includes('capability_value') && !same(data.capability_value, original.capability_value)) {
      const commands = original.capability_commands;
      if (!original.capability_id || !isRecord(original.args) || data.capability_value === undefined || (commands !== undefined && (!Array.isArray(commands) || !commands.length || !isRecord(commands[0])))) throw new Error('This capability cannot be updated safely. Use the web editor.');
      if (original.command && original.command !== 'set_state') throw new Error('Capability commands require set_state.');
      const first = Array.isArray(commands) ? commands[0] : undefined;
      const property = original.capability_property || first?.property || (Object.prototype.hasOwnProperty.call(original.args, original.capability_id) ? original.capability_id : '');
      const previous = original.args[property];
      if (typeof property !== 'string' || !property || !Object.prototype.hasOwnProperty.call(original.args, property) || (original.capability_value !== undefined && !same(previous, original.capability_value))
        || (first && (first.id !== original.capability_id || first.property !== property || !same(first.value, previous)))
        || (Array.isArray(commands) && commands.slice(1).some((item: unknown) => !isRecord(item) || item.property === property))) throw new Error('Capability metadata and arguments do not agree. Use the web editor.');
      if (original.ui != null && !isRecord(original.ui)) throw new Error('Unsupported UI metadata cannot be safely updated.');
      data.args = { ...original.args, [property]: data.capability_value };
      if (Array.isArray(commands)) data.capability_commands = [{ ...first, value: data.capability_value }, ...commands.slice(1)];
      data.ui = { ...(isRecord(original.ui) ? original.ui : {}), args_mode: 'json', args_text: JSON.stringify({ command: data.command || 'set_state', args: data.args }, null, 2) };
    }
  }
  if (kind === 'trigger.device_state' && Array.isArray(data.conditions) && data.conditions.length && (!Array.isArray(data.additional_conditions) || !data.additional_conditions.length) && changed.some((key) => ['key', 'op', 'value'].includes(key))) throw new Error('This trigger uses a conditions list. Edit its conditions in the web editor.');
  if (data.ui != null && !isRecord(data.ui) && ((kind === 'trigger.schedule' && changed.includes('cron')) || ((kind === 'logic.if' || kind === 'trigger.device_state') && changed.includes('value')) || (kind === 'action.send_command' && changed.includes('args')) || (['action.send_command', 'trigger.device_state'].includes(kind) && changed.includes('targets')))) throw new Error('Unsupported UI metadata cannot be safely updated.');
  if (kind === 'trigger.schedule' && changed.includes('cron')) data.ui = { ...(isRecord(data.ui) ? data.ui : {}), schedule_mode: 'cron' };
  if ((kind === 'logic.if' || kind === 'trigger.device_state') && changed.includes('value')) {
    data.ui = { ...(isRecord(data.ui) ? data.ui : {}), value_text: data.value === undefined ? '' : JSON.stringify(data.value), ...(kind === 'trigger.device_state' ? { value_mode: 'json' } : {}) };
  }
  if (kind === 'action.send_command' && changed.includes('args')) data.ui = { ...(isRecord(data.ui) ? data.ui : {}), args_mode: 'json', args_text: JSON.stringify({ command: data.command || 'set_state', args: data.args ?? {} }, null, 2) };
  if ((kind === 'action.send_command' || kind === 'trigger.device_state') && changed.includes('targets') && isRecord(data.targets) && isRecord(data.ui)) {
    const selector = typeof data.targets.selector === 'string' ? data.targets.selector : '';
    data.ui = { ...data.ui, target_mode: data.targets.type === 'device' ? 'device' : kind === 'action.send_command' && selector.startsWith('group:') ? 'group' : kind === 'trigger.device_state' && /^(group|tag):/i.test(selector) ? 'collection' : 'selector' };
  }
  if (kind === 'trigger.device_state' && changed.includes('key') && data.capability_id) data.capability_property = data.key;
  if (kind === 'trigger.device_state' && Array.isArray(data.additional_conditions) && data.additional_conditions.length && Array.isArray(data.conditions) && data.conditions.length && changed.some((key) => ['key', 'op', 'value'].includes(key))) {
    data.conditions = [{ ...data.conditions[0], key: data.key, op: data.op, value: data.value }, ...data.conditions.slice(1)];
  }
  return data;
}

type Props = { node?: WorkflowNode; edges: WorkflowEdge[]; editable: boolean; deviceOptions?: { id: string; name: string; raw?: unknown }[]; groupOptions?: { id: string; name: string; members?: unknown[] }[]; tagOptions?: { id: string; name: string; members?: unknown[] }[]; onClose: () => void; onApply: (data: unknown) => void; onConnect: () => void; onRemove: (index: number) => void };

export function WorkflowNodeSheet(props: Props) {
  return props.node ? <NodeSheetContent key={props.node.id} {...props} node={props.node} /> : null;
}

function NodeSheetContent({ node, edges, editable, deviceOptions = [], groupOptions = [], tagOptions = [], onClose, onApply, onConnect, onRemove }: Props & { node: WorkflowNode }) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const data = isRecord(node.data) ? node.data : {};
    const fields = FIELDS[node.kind.toLowerCase()] || [];
    return Object.fromEntries(fields.map((field) => [field.key, data[field.key] === undefined ? '' : field.type === 'json' ? JSON.stringify(data[field.key], null, 2) : String(data[field.key])]));
  });
  const [changed, setChanged] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [sheetKey, setSheetKey] = useState(0);
  const [advanced, setAdvanced] = useState(false);
  const discardChanges = (action: () => void, dismissed = false) => {
    if (!changed.length) { action(); return; }
    confirmWorkflow({ title: 'Discard configuration edits?', message: 'Apply these changes before leaving, or discard them.', cancelLabel: 'Keep editing', confirmLabel: 'Discard', onConfirm: action, onCancel: dismissed ? () => setSheetKey((value) => value + 1) : undefined });
  };
  const fields = FIELDS[node?.kind.toLowerCase() || ''];
  let target: any;
  try { target = JSON.parse(values.targets || '{}'); } catch { target = {}; }
  const targets = target.type === 'device' && Array.isArray(target.ids)
    ? target.ids.map((id: string) => deviceOptions.find((device) => device.id === id)?.raw).filter(Boolean)
    : target.type === 'selector' && typeof target.selector === 'string' && /^(group|tag):/i.test(target.selector)
      ? (target.selector.toLowerCase().startsWith('tag:') ? tagOptions : groupOptions).find((group) => group.id.toLowerCase() === target.selector.slice(target.selector.indexOf(':') + 1).toLowerCase())?.members || [] : [];
  const allResolved = target.type !== 'device' || !Array.isArray(target.ids) || targets.length === target.ids.length;
  const isAction = node.kind.toLowerCase() === 'action.send_command';
  const capabilities: Capability[] = allResolved ? compatibleCapabilities(targets, { writable: isAction }).filter((item: Capability) => isAction ? item.writable : item.readable) : [];
  const selectedCapability = capabilities.find((item) => item.id === values.capability_id);
  const extraFields = isRecord(node.data) ? Object.entries(node.data).filter(([key]) => !fields?.some((field) => field.key === key)) : [];
  const setField = (key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setChanged((prev) => prev.includes(key) ? prev : [...prev, key]);
  };
  const renderField = (field: Field) => {
    const value = values[field.key] ?? '';
    const update = (next: string) => setField(field.key, next);
    if (field.key === 'cron') return <ScheduleControl key={field.key} value={value} onChange={update} />;
    if (field.key === 'targets') return <TargetControl key={field.key} value={value} onChange={update} devices={deviceOptions} groups={[...groupOptions, ...(isAction ? [] : tagOptions.map((item) => ({ ...item, name: `Tag: ${item.name}`, selector: `tag:${item.id}` })))]} />;
    if (field.key === 'op') return <OperatorControl key={field.key} value={value || 'exists'} onChange={update} allowChanged={node.kind.toLowerCase() === 'trigger.device_state'} allowed={selectedCapability && !isAction ? operatorsForCapability(selectedCapability) : undefined} />;
    if (field.key === 'value' || field.key === 'capability_value') return selectedCapability ? <CapabilityValueControl key={`${field.key}-${selectedCapability.id}`} label={field.label} value={value} onChange={update} capability={selectedCapability} /> : <ValueControl key={field.key} label={field.label} value={value} onChange={update} />;
    if (field.key === 'ignore_retained' || field.key === 'wait_for_result') return <BooleanControl key={field.key} label={field.key === 'ignore_retained' ? 'Ignore retained updates' : 'Wait for result'} value={value} onChange={update} />;
    if (field.key === 'capability_id') return <View key={field.key} style={styles.field}><Text style={styles.label}>Capability</Text><Text accessibilityLabel="Capability ID" style={styles.note}>{selectedCapability?.label || value || 'Not selected'}</Text>{capabilities.length ? <View style={styles.capabilities}>{capabilities.filter((item) => ['binary', 'numeric', 'enum', 'string'].includes(item.type)).map((item) => <Chip key={item.id} label={item.label} selected={value === item.id} onPress={() => {
      setField('capability_id', item.id);
      setField(node.kind.toLowerCase() === 'action.send_command' ? 'capability_value' : 'value', JSON.stringify(item.type === 'binary' ? true : item.type === 'numeric' ? item.min ?? 0 : item.type === 'enum' ? item.enumValues[0] || '' : ''));
      if (node.kind.toLowerCase() === 'trigger.device_state' && !operatorsForCapability(item).includes(values.op || 'exists')) setField('op', 'exists');
    }} />)}</View> : <Text style={styles.note}>No shared capability metadata is available for this target.</Text>}</View>;
    return <View key={field.key} style={styles.field}>
      <Text style={styles.label}>{field.label}</Text>
      <TextInput accessibilityLabel={field.label} value={value} onChangeText={update} multiline={field.type === 'json' || field.key === 'message'} keyboardType={field.type === 'integer' || field.type === 'number' ? 'decimal-pad' : 'default'} autoCapitalize="none" style={[configInputStyle, (field.type === 'json' || field.key === 'message') && styles.multiline]} />
    </View>;
  };
  const primaryFields = fields?.filter((field) => !['cooldown_sec', 'ignore_retained', 'result_timeout_sec', 'args'].includes(field.key) && (field.key !== 'capability_value' || values.capability_id) && !(field.key === 'key' && values.capability_id));
  const advancedFields = fields?.filter((field) => ['cooldown_sec', 'ignore_retained', 'result_timeout_sec', 'args'].includes(field.key));
  return (
    <Sheet key={sheetKey} visible={!!node} title={node ? workflowNodeTitle(node.kind) : 'Node'} subtitle={node ? `${node.id} · ${node.kind}` : undefined} onClose={() => discardChanges(onClose, true)}>
      {node ? <>
        <View style={styles.intro}><View style={styles.introIcon}><Icon name="options-outline" color={colors.primaryLight} /></View><View style={styles.flex}><Text style={styles.heading}>Configure step</Text><Text style={styles.note}>Changes apply to this workflow.</Text></View></View>
        {editable && node.kind.toLowerCase() === 'action.notify_email' ? <Text style={styles.note}>The server refreshes email recipients on save.</Text> : null}
        {!editable ? workflowFields(node.data).map((field, index) => <View key={`${field.label}-${index}`}><Text style={styles.label}>{field.label}</Text><Text style={styles.note}>{field.value}</Text></View>) : !fields ? <Text style={styles.note}>Unknown node type: configuration is read-only.</Text> : node.data != null && !isRecord(node.data) ? <Text style={styles.note}>Non-object configuration is read-only.</Text> : fields.length === 0 ? <Text style={styles.note}>No configuration fields.</Text> : fields.map((field) => (
          primaryFields?.includes(field) ? renderField(field) : null
        ))}
        {editable && node.data != null && !isRecord(node.data) ? workflowFields(node.data).map((field) => <Text key={field.label} style={styles.note}>{field.value}</Text>) : null}
        {editable && ((advancedFields?.length || 0) > 0 || extraFields.length > 0) ? <>
          <Pressable accessibilityRole="button" accessibilityLabel="Advanced settings" accessibilityState={{ expanded: advanced }} onPress={() => setAdvanced((value) => !value)} style={styles.advanced}><Text style={styles.advancedText}>Advanced settings</Text><Icon name={advanced ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} /></Pressable>
          {advanced ? <View style={styles.advancedContent}>{advancedFields?.map(renderField)}{extraFields.length ? <Text style={styles.note}>Additional settings are retained and shown read-only.</Text> : null}{extraFields.map(([key, value]) => <View key={key}><Text style={styles.label}>{key}</Text><Text selectable style={styles.note}>{JSON.stringify(value, null, 2) ?? String(value)}</Text></View>)}</View> : null}
        </> : null}
        {editable && fields && fields.length > 0 && (node.data == null || isRecord(node.data)) ? <Button title="Apply configuration" disabled={!changed.length} onPress={() => { try { const semantic = changed.includes('capability_id') ? selectedCapability : undefined; if (changed.includes('capability_id') && !semantic) throw new Error('Select an available capability.'); const valueKey = isAction ? 'capability_value' : 'value'; if (selectedCapability && changed.includes(valueKey) && !isCapabilityValueValid(JSON.parse(values[valueKey] || 'null'), selectedCapability)) throw new Error('Value does not match the selected capability.'); onApply(updateConfiguration(node, values, changed, semantic)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Invalid configuration.'); } }} /> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Text style={styles.heading}>Connections</Text>
        {edges.map((edge, index) => edge.from === node.id || edge.to === node.id ? <View key={`${index}`} style={styles.connection}>
          <Text style={styles.connectionText}>{edge.from}{edge.label ? ` (${edge.label})` : ''} → {edge.to}</Text>
          {editable ? <Button title={`Remove connection ${index + 1}`} variant="danger" onPress={() => onRemove(index)} /> : null}
        </View> : null)}
        {editable ? <><Text style={styles.note}>Removing the first branch shifts the second to Then/Body.</Text><Button title="Connect to another step" variant="secondary" onPress={() => discardChanges(onConnect)} /></> : null}
        {!editable ? <Pressable accessibilityRole="button" accessibilityLabel="Back to workflow" onPress={onClose} style={styles.input}><Text style={styles.note}>Back to workflow</Text></Pressable> : null}
      </> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  heading: { color: colors.text, fontSize: 16, fontWeight: '700' },
  label: { color: colors.text, fontSize: 14, fontWeight: '700' },
  input: { color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: spacing.sm, minHeight: 44 },
  note: { color: colors.muted, lineHeight: 20 },
  error: { color: colors.danger },
  connection: { gap: spacing.sm, backgroundColor: colors.surfaceDeep, borderColor: colors.borderSoft, borderWidth: 1, borderRadius: 16, padding: spacing.md },
  connectionText: { color: colors.text, fontWeight: '600' },
  field: { gap: spacing.sm },
  multiline: { minHeight: 80, paddingVertical: spacing.sm, textAlignVertical: 'top' },
  intro: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  introIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.primarySurface, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  advanced: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.borderSoft },
  advancedText: { color: colors.text, fontWeight: '700' },
  advancedContent: { gap: spacing.lg },
  capabilities: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

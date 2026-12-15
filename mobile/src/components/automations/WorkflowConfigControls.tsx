import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Chip, HnSwitch, SegmentedControl } from '@/components/ui/primitives';
import { colors, radii, spacing } from '@/theme/tokens';

type Option = { id: string; name: string; selector?: string };
const inputStyle = { color: colors.text, backgroundColor: colors.surfaceDeep, borderColor: colors.border, borderWidth: 1, borderRadius: radii.md, minHeight: 48, paddingHorizontal: 13, fontSize: 16 } as const;
const parse = (value: string): unknown => { try { return JSON.parse(value); } catch { return undefined; } };
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

export function ScheduleControl({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const parts = value.trim().split(/\s+/);
  const daily = parts.length === 6 && parts[0] === '0' && /^\d+$/.test(parts[1]) && /^\d+$/.test(parts[2]) && parts.slice(3).every((part) => part === '*');
  const hourly = parts.length === 6 && parts[0] === '0' && /^\d+$/.test(parts[1]) && parts.slice(2).every((part) => part === '*');
  const interval = parts.length === 6 && parts[0] === '0' && /^\*\/\d+$/.test(parts[1]) && parts.slice(2).every((part) => part === '*');
  const weekly = parts.length === 6 && parts[0] === '0' && /^\d+$/.test(parts[1]) && /^\d+$/.test(parts[2]) && parts[3] === '*' && parts[4] === '*' && /^[0-6]$/.test(parts[5]);
  type Preset = 'daily' | 'weekly' | 'hourly' | 'interval' | 'custom';
  const [preset, setPreset] = useState<Preset>(daily ? 'daily' : weekly ? 'weekly' : hourly ? 'hourly' : interval ? 'interval' : 'custom');
  const [time, setTime] = useState(daily || weekly ? `${parts[2].padStart(2, '0')}:${parts[1].padStart(2, '0')}` : '08:00');
  const [weekday, setWeekday] = useState(weekly ? parts[5] : '1');
  const [minute, setMinute] = useState(hourly ? parts[1] : '0');
  const [every, setEvery] = useState(interval ? parts[1].slice(2) : '5');
  const build = (mode: Preset, next: string, day = weekday) => {
    if (mode === 'custom') { onChange(next); return; }
    if (mode === 'daily' || mode === 'weekly') {
      const match = /^(\d{1,2}):(\d{2})$/.exec(next);
      onChange(match && Number(match[1]) < 24 && Number(match[2]) < 60 ? `0 ${Number(match[2])} ${Number(match[1])} * * ${mode === 'weekly' ? day : '*'}` : '');
    } else {
      const number = Number(next);
      const valid = /^\d+$/.test(next) && (mode === 'hourly' ? number >= 0 && number <= 59 : number >= 1 && number <= 59);
      onChange(valid ? mode === 'hourly' ? `0 ${number} * * * *` : `0 */${number} * * * *` : '');
    }
  };
  return <View style={styles.group}>
    <Text style={styles.label}>Repeat</Text>
    <SegmentedControl label="Schedule" value={preset} onChange={(next) => { setPreset(next); build(next, next === 'daily' || next === 'weekly' ? time : next === 'hourly' ? minute : next === 'interval' ? every : value); }} options={[{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'hourly', label: 'Hourly' }, { value: 'interval', label: 'Minutes' }, { value: 'custom', label: 'Cron' }]} />
    {preset === 'weekly' ? <View style={styles.wrap}>{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, index) => <Chip key={day} label={day} selected={weekday === String(index)} onPress={() => { setWeekday(String(index)); build('weekly', time, String(index)); }} />)}</View> : null}
    {preset === 'daily' || preset === 'weekly' ? <><Text style={styles.label}>Time · 24-hour</Text><TextInput accessibilityLabel="Schedule time" value={time} onChangeText={(text) => { setTime(text); build(preset, text); }} placeholder="08:00" placeholderTextColor={colors.muted} style={inputStyle} /></> : null}
    {preset === 'hourly' ? <><Text style={styles.label}>Minute of the hour</Text><TextInput accessibilityLabel="Minute of the hour" keyboardType="number-pad" value={minute} onChangeText={(text) => { setMinute(text); build(preset, text); }} style={inputStyle} /></> : null}
    {preset === 'interval' ? <><Text style={styles.label}>Every number of minutes</Text><TextInput accessibilityLabel="Every number of minutes" keyboardType="number-pad" value={every} onChangeText={(text) => { setEvery(text); build(preset, text); }} style={inputStyle} /></> : null}
    {preset === 'custom' ? <><Text style={styles.label}>Cron (six fields)</Text><TextInput accessibilityLabel="Cron (six fields)" value={value} onChangeText={onChange} autoCapitalize="none" style={inputStyle} /></> : null}
    <Text style={styles.hint}>{value ? `Schedule: ${value}` : 'Enter a valid schedule.'}</Text>
  </View>;
}

export function TargetControl({ value, onChange, devices, groups }: { value: string; onChange: (value: string) => void; devices: Option[]; groups: Option[] }) {
  const parsed = parse(value);
  const target = object(parsed) ? parsed : {};
  const selector = typeof target.selector === 'string' ? target.selector : '';
  const ids = Array.isArray(target.ids) ? target.ids.filter((id): id is string => typeof id === 'string') : [];
  type TargetMode = 'device' | 'group' | 'selector';
  const current: TargetMode = target.type === 'device' ? 'device' : /^(group|tag):/i.test(selector) ? 'group' : 'selector';
  const [mode, setMode] = useState<TargetMode>(current);
  const change = (patch: Record<string, unknown>) => onChange(JSON.stringify({ ...target, ...patch }));
  return <View style={styles.group}>
    <Text style={styles.label}>Target</Text>
    <SegmentedControl label="Target type" value={mode} onChange={(next) => { setMode(next); change(next === 'device' ? { type: 'device', ids: [], selector: '' } : { type: 'selector', ids: [], selector: '' }); }} options={[{ value: 'device', label: 'Device' }, { value: 'group', label: 'Group' }, { value: 'selector', label: 'Selector' }]} />
    {mode === 'device' ? <><Text style={styles.hint}>Choose one or more devices</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{devices.map((item) => <Chip key={item.id} label={item.name} selected={ids.includes(item.id)} onPress={() => change({ type: 'device', ids: ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id], selector: '' })} />)}{ids.filter((id) => !devices.some((item) => item.id === id)).map((id) => <Chip key={id} label={`${id} (unavailable)`} selected onPress={() => change({ type: 'device', ids: ids.filter((item) => item !== id), selector: '' })} />)}</ScrollView></> : null}
    {mode === 'group' ? <><Text style={styles.hint}>Choose a group or tag</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{groups.map((item) => <Chip key={item.selector || item.id} label={item.name} selected={selector === (item.selector || `group:${item.id}`)} onPress={() => change({ type: 'selector', ids: [], selector: item.selector || `group:${item.id}` })} />)}</ScrollView>{selector && !groups.some((item) => selector === (item.selector || `group:${item.id}`)) ? <Text style={styles.hint}>Current: {selector}</Text> : null}</> : null}
    {mode === 'selector' ? <TextInput accessibilityLabel="Target selector" value={selector} placeholder="e.g. tag:kitchen" placeholderTextColor={colors.muted} autoCapitalize="none" onChangeText={(text) => change({ type: 'selector', ids: [], selector: text })} style={inputStyle} /> : null}
  </View>;
}

const operators = [
  { id: 'exists', name: 'Has value' }, { id: 'changed', name: 'Changes' }, { id: 'eq', name: 'Equals' },
  { id: 'neq', name: 'Not equal' }, { id: 'gt', name: 'Greater than' }, { id: 'gte', name: 'At least' },
  { id: 'lt', name: 'Less than' }, { id: 'lte', name: 'At most' },
];

export function OperatorControl({ value, onChange, allowChanged, allowed }: { value: string; onChange: (value: string) => void; allowChanged: boolean; allowed?: string[] }) {
  return <View style={styles.group}><Text style={styles.label}>Condition</Text><View style={styles.wrap}>{operators.filter((item) => (allowChanged || item.id !== 'changed') && (!allowed || allowed.includes(item.id))).map((item) => <Chip key={item.id} label={item.name} selected={item.id === value} onPress={() => onChange(item.id)} />)}</View></View>;
}

export function BooleanControl({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <View style={styles.boolean}><Text style={styles.label}>{label}</Text><HnSwitch label={label} value={value === 'true'} onChange={(next) => onChange(String(next))} /></View>;
}

export function ValueControl({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const parsed = parse(value);
  type ValueMode = 'boolean' | 'number' | 'text' | 'json';
  const initial: ValueMode = typeof parsed === 'boolean' ? 'boolean' : typeof parsed === 'number' ? 'number' : typeof parsed === 'string' ? 'text' : 'json';
  const [mode, setMode] = useState<ValueMode>(initial);
  const [text, setText] = useState(initial === 'text' || initial === 'number' ? String(parsed) : '');
  return <View style={styles.group}><Text style={styles.label}>{label.replace(' (JSON)', '')}</Text>
    <SegmentedControl label={`${label} type`} value={mode} onChange={(next) => { setMode(next); if (next === 'boolean') onChange('true'); else if (next === 'number') { setText('0'); onChange('0'); } else if (next === 'text') { setText(''); onChange('""'); } }} options={[{ value: 'boolean', label: 'On / off' }, { value: 'number', label: 'Number' }, { value: 'text', label: 'Text' }, { value: 'json', label: 'JSON' }]} />
    {mode === 'boolean' ? <BooleanControl label="Value" value={value} onChange={onChange} /> : mode === 'json' ? <TextInput accessibilityLabel={label} multiline value={value} onChangeText={onChange} autoCapitalize="none" style={[inputStyle, styles.multiline]} /> : <TextInput accessibilityLabel={label} value={text} keyboardType={mode === 'number' ? 'decimal-pad' : 'default'} onChangeText={(next) => { setText(next); onChange(mode === 'number' ? next.trim() && Number.isFinite(Number(next)) ? JSON.stringify(Number(next)) : 'invalid number' : JSON.stringify(next)); }} style={inputStyle} />}
  </View>;
}

export function CapabilityValueControl({ label, value, onChange, capability }: { label: string; value: string; onChange: (value: string) => void; capability: { type: string; min: number | null; max: number | null; unit: string; enumValues: string[] } }) {
  const parsed = parse(value);
  if (capability.type === 'binary') return <BooleanControl label={label} value={value} onChange={onChange} />;
  if (capability.type === 'enum') return <View style={styles.group}><Text style={styles.label}>{label}</Text><View style={styles.wrap}>{capability.enumValues.map((option) => <Chip key={option} label={option} selected={parsed === option} onPress={() => onChange(JSON.stringify(option))} />)}</View></View>;
  if (capability.type === 'numeric') return <NumericCapabilityValue label={label} value={value} onChange={onChange} capability={capability} />;
  if (capability.type !== 'string') return <ValueControl label={label} value={value} onChange={onChange} />;
  return <View style={styles.group}>
    <Text style={styles.label}>{label}{capability.unit ? ` · ${capability.unit}` : ''}</Text>
    <TextInput accessibilityLabel={label} value={typeof parsed === 'string' ? parsed : ''} onChangeText={(text) => onChange(JSON.stringify(text))} style={inputStyle} />
  </View>;
}

function NumericCapabilityValue({ label, value, onChange, capability }: { label: string; value: string; onChange: (value: string) => void; capability: { min: number | null; max: number | null; unit: string } }) {
  const [text, setText] = useState(value);
  return <View style={styles.group}>
    <Text style={styles.label}>{label}{capability.unit ? ` · ${capability.unit}` : ''}</Text>
    <TextInput accessibilityLabel={label} value={text} keyboardType="decimal-pad" onChangeText={(next) => { setText(next); onChange(next.trim() && Number.isFinite(Number(next)) ? JSON.stringify(Number(next)) : 'invalid number'); }} style={inputStyle} />
    {capability.min != null || capability.max != null ? <Text style={styles.hint}>Range: {capability.min ?? 'unbounded'} to {capability.max ?? 'unbounded'}</Text> : null}
  </View>;
}

export const configInputStyle = inputStyle;
const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  label: { color: colors.text, fontSize: 14, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  chips: { gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  boolean: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  multiline: { paddingVertical: spacing.sm, minHeight: 78, textAlignVertical: 'top' },
});

import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, HnSwitch, SegmentedControl } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { useHomeData } from '@/state/HomeDataProvider';
import { collectFavoriteFieldOptionsFromDevice, deviceControls } from '@/shared/core';
import { colors, radii, spacing } from '@/theme/tokens';

export type WidgetSettings = Record<string, unknown>;
export type SaveWidgetSettings = (instanceId: string, settings: WidgetSettings) => Promise<{ ok: boolean; conflict?: boolean; error?: string }>;

type Props = {
  visible: boolean;
  onClose: () => void;
  instanceId: string;
  widgetType: string;
  settings: WidgetSettings;
  onSaveSettings?: SaveWidgetSettings;
};

export function WidgetSettingsSheet({ visible, onClose, instanceId, widgetType, settings, onSaveSettings }: Props) {
  if (!visible) return null;
  return <SettingsContent visible={visible} onClose={onClose} instanceId={instanceId} widgetType={widgetType} settings={settings} onSaveSettings={onSaveSettings} />;
}

function SettingsContent({ visible, onClose, instanceId, widgetType, settings, onSaveSettings }: Props) {
  const { devices, groups, automations, offline } = useHomeData();
  const [draft, setDraft] = useState<WidgetSettings>(settings);
  const [city, setCity] = useState(String(settings.city || settings.location || ''));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const set = (key: string, value: unknown) => setDraft((current) => ({ ...current, [key]: value }));
  const save = async () => {
    if (!onSaveSettings || offline || saving || conflict) return;
    let next = { ...draft };
    if (widgetType === 'homenavi.weather' && city.trim() !== String(settings.city || settings.location || '').trim()) {
      delete next.lat;
      delete next.lon;
      delete next.location_name;
      delete next.location;
      next = { ...next, city: city.trim() };
    }
    setSaving(true);
    setError('');
    try {
      const result = await onSaveSettings(instanceId, next);
      if (result.ok) onClose();
      else {
        setError(result.error || 'Widget settings could not be saved.');
        if (result.conflict) setConflict(true);
      }
    } catch {
      setError('Widget settings could not be saved.');
    } finally {
      setSaving(false);
    }
  };
  const options = (entries: { id: string; name: string }[], selected: (id: string) => boolean, select: (id: string) => void) => entries.length ? entries.map((entry) => (
    <Pressable key={entry.id} accessibilityRole="checkbox" accessibilityState={{ checked: selected(entry.id), disabled: saving }} disabled={saving} onPress={() => select(entry.id)} style={styles.option}>
      <Text style={styles.optionText}>{entry.name}</Text><Text style={styles.check}>{selected(entry.id) ? '✓' : '○'}</Text>
    </Pressable>
  )) : <Text style={styles.muted}>No options available.</Text>;
  const deviceEntries = devices.map((device) => ({ id: String(device.ersId || device.hdpId || device.key), name: device.name, aliases: [device.ersId, device.hdpId, device.key, device.raw?.id].filter(Boolean).map(String) }));
  const matchesDevice = (id: string, value: unknown) => deviceEntries.find((entry) => entry.id === id)?.aliases.includes(String(value)) || false;
  const selectedDevice = String(draft.device_id || draft.ers_device_id || draft.hdp_device_id || '');
  const selectedEntry = deviceEntries.find((entry) => matchesDevice(entry.id, selectedDevice));
  const device = selectedEntry ? devices[deviceEntries.indexOf(selectedEntry)] : undefined;
  const controls = device ? deviceControls(device.raw) : [];
  const configuredControls = Array.isArray(draft.controls) ? draft.controls.filter((key): key is string => typeof key === 'string') : null;
  const configuredFields = Array.isArray(draft.fields) ? draft.fields.filter((key): key is string => typeof key === 'string') : [];
  const controlIds = controls.map((control: { id: string }) => String(control.id));
  const availableFields: string[] = device ? collectFavoriteFieldOptionsFromDevice(device.raw) : [];
  const controlEntries = [...controls.map((control: { id: string; label: string }) => ({ id: String(control.id), name: `Control: ${control.label}` })), ...(configuredControls || []).filter((id) => !controlIds.some((key: string) => key.toLowerCase() === id.toLowerCase())).map((id) => ({ id, name: `Control: ${id} (unavailable)` }))];
  const fieldEntries = [...availableFields, ...configuredFields.filter((id) => !availableFields.some((key) => key.toLowerCase() === id.toLowerCase()))].map((id) => ({ id, name: `State: ${id.replace(/[_-]+/g, ' ')}` }));
  const hasKey = (keys: string[], id: string) => keys.some((key) => key.toLowerCase() === id.toLowerCase());
  const toggleKey = (keys: string[], id: string) => hasKey(keys, id) ? keys.filter((key) => key.toLowerCase() !== id.toLowerCase()) : [...keys, id];

  return (
    <Sheet visible={visible} title="Widget settings" onClose={onClose}>
      {widgetType === 'homenavi.weather' ? <>
        <Text style={styles.label}>City</Text>
        <TextInput accessibilityLabel="Weather city" value={city} onChangeText={setCity} placeholder="Enter a city" placeholderTextColor={colors.muted} style={styles.input} editable={!saving} />
        <Text style={styles.muted}>Entering a city replaces the saved coordinates.</Text>
        <Text style={styles.label}>Temperature unit</Text>
        <SegmentedControl label="Temperature unit" value={String(draft.unit || 'c').toLowerCase() === 'f' ? 'f' : 'c'} options={[{ value: 'c', label: 'Celsius' }, { value: 'f', label: 'Fahrenheit' }]} onChange={(value) => set('unit', value)} />
      </> : null}
      {widgetType === 'homenavi.device' || widgetType === 'homenavi.device.graph' ? <><Text style={styles.label}>Device</Text>{options(deviceEntries, (id) => matchesDevice(id, selectedDevice), (id) => {
        setDraft((current) => {
          const next: WidgetSettings = { ...current, device_id: id };
          if (widgetType === 'homenavi.device' && !matchesDevice(id, selectedDevice)) {
            next.controls = [];
            next.fields = [];
          }
          delete next.ers_device_id;
          delete next.hdp_device_id;
          return next;
        });
      })}</> : null}
      {widgetType === 'homenavi.device' && device ? <>
        <Text style={styles.label}>Controls</Text>
        {options(controlEntries, (id) => hasKey(configuredControls ?? controlIds, id), (id) => setDraft((current) => ({
          ...current, controls: toggleKey(Array.isArray(current.controls) ? current.controls.filter((key): key is string => typeof key === 'string') : controlIds, id),
        })))}
        <Text style={styles.label}>State fields</Text>
        {options(fieldEntries, (id) => hasKey(configuredFields, id), (id) => setDraft((current) => ({
          ...current, fields: toggleKey(Array.isArray(current.fields) ? current.fields.filter((key): key is string => typeof key === 'string') : [], id),
        })))}
      </> : null}
      {widgetType === 'homenavi.device.graph' ? <><Text style={styles.label}>Metric key</Text><TextInput accessibilityLabel="Metric key" value={String(draft.metric_key ?? draft.metric ?? draft.field ?? '')} onChangeText={(value) => setDraft((current) => { const next: WidgetSettings = { ...current, metric_key: value }; delete next.metric; delete next.field; return next; })} autoCapitalize="none" placeholder="e.g. temperature" placeholderTextColor={colors.muted} style={styles.input} editable={!saving} /></> : null}
      {widgetType === 'homenavi.device.multi' ? <><Text style={styles.label}>Devices</Text>{options(deviceEntries, (id) => Array.isArray(draft.device_ids) && draft.device_ids.some((value) => matchesDevice(id, value)), (id) => {
        setDraft((current) => { const values = Array.isArray(current.device_ids) ? current.device_ids : []; const selected = values.some((value) => matchesDevice(id, value)); return { ...current, device_ids: selected ? values.filter((value) => !matchesDevice(id, value)) : [...values, id] }; });
      })}<Text style={styles.label}>Groups</Text>{options(groups.map((group) => ({ id: String(group.id), name: group.name })), (id) => Array.isArray(draft.group_ids) && draft.group_ids.includes(id), (id) => {
        setDraft((current) => { const values = Array.isArray(current.group_ids) ? current.group_ids : []; return { ...current, group_ids: values.includes(id) ? values.filter((value) => value !== id) : [...values, id] }; });
      })}</> : null}
      {widgetType === 'homenavi.group.controls' ? <><Text style={styles.label}>Group</Text>{options(groups.map((group) => ({ id: String(group.id), name: group.name })), (id) => id === (draft.group_id || (Array.isArray(draft.group_ids) ? draft.group_ids[0] : '')), (id) => {
        setDraft((current) => ({ ...current, group_id: id, group_ids: [id] }));
      })}</> : null}
      {widgetType === 'homenavi.automation.manual_trigger' ? <><Text style={styles.label}>Automation</Text>{options(automations.map((automation) => ({ id: String(automation.id), name: automation.name })), (id) => draft.workflow_id === id, (id) => set('workflow_id', id))}</> : null}
      {widgetType === 'homenavi.map' ? <>
        <View style={styles.switchRow}><Text style={styles.label}>Show rooms</Text><HnSwitch label="Show rooms" value={draft.show_rooms !== false} onChange={(value) => set('show_rooms', value)} disabled={saving} /></View>
        <View style={styles.switchRow}><Text style={styles.label}>Show devices</Text><HnSwitch label="Show devices" value={draft.show_devices !== false} onChange={(value) => set('show_devices', value)} disabled={saving} /></View>
      </> : null}
      {offline ? <Text style={styles.muted}>Settings cannot be saved while offline.</Text> : null}
      {!onSaveSettings ? <Text style={styles.muted}>Settings are not available on this dashboard yet.</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {conflict ? <Text style={styles.muted}>Refresh the dashboard if needed, then close and reopen settings.</Text> : null}
      <Button title="Save settings" onPress={() => void save()} loading={saving} disabled={offline || !onSaveSettings || conflict} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.text, fontSize: 15, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  error: { color: colors.danger, lineHeight: 19 },
  input: { color: colors.text, backgroundColor: colors.surfaceDeep, borderColor: colors.border, borderWidth: 1, borderRadius: radii.md, minHeight: 48, paddingHorizontal: spacing.md },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: colors.borderSoft, gap: spacing.sm },
  optionText: { color: colors.text, flex: 1 },
  check: { color: colors.primaryLight, fontSize: 20 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});

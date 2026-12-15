import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { Button, Chip } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { createIdempotencyKey } from '@/lib/pkce';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { capabilitiesForDevice } from '@/shared/core';
import { colors, spacing } from '@/theme/tokens';

type Kind = 'device' | 'group' | 'automation';
type BasicCapability = { writable: boolean; type: string; property: string; id: string };
export function CreateEntitySheet({ kind, visible, onClose }: { kind: Kind; visible: boolean; onClose: () => void }) {
  return visible ? <CreateContent kind={kind} onClose={onClose} /> : null;
}

function CreateContent({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  const { client, profile } = useSession();
  const { devices, rawDevices, offline, refresh } = useHomeData();
  const [name, setName] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const [binding, setBinding] = useState('');
  const [createdId, setCreatedId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const key = useRef(createIdempotencyKey());
  const options = kind === 'device' ? rawDevices.filter((device) => !device.ersId && device.hdpId) : devices.filter((device) => device.ersId);
  const save = async () => {
    if (!client || offline || saving) return;
    if (!name.trim()) { setError('Enter a name.'); return; }
    setSaving(true);
    setError('');
    try {
      if (kind === 'device') {
        let id = createdId;
        if (!id) {
          const result = await client.createErsDevice({ name: name.trim() });
          if (!result.success || !result.data?.id) throw new Error(result.error || 'Device could not be created.');
          id = result.data.id;
          setCreatedId(id);
        }
        if (binding) {
          const result = await client.setErsDeviceBindings(id, [binding]);
          if (!result.success) throw new Error(`Device was created, but binding failed: ${result.error || 'try again.'}`);
        }
      } else if (kind === 'group') {
        const result = await client.createErsGroup({ name: name.trim(), device_ids: ids }, key.current);
        if (!result.success) throw new Error(result.error || 'Group could not be created.');
      } else {
        const selected = devices.find((device) => device.key === ids[0]);
        const capability = selected ? capabilitiesForDevice(selected.raw).find((item: BasicCapability) => item.writable && item.type === 'binary') : undefined;
        const nodes: any[] = [{ id: 'manual', kind: 'trigger.manual', x: 0, y: 0, data: {} }];
        const edges: { from: string; to: string }[] = [];
        if (selected && capability) {
          const targetId = selected.raw?.device_id || selected.raw?.external_id || selected.raw?.id;
          const args = { [capability.property]: true };
          nodes.push({ id: 'action', kind: 'action.send_command', x: 250, y: 0, data: { targets: { type: 'device', ids: [targetId], selector: '' }, command: 'set_state', args, capability_id: capability.id, capability_property: capability.property, capability_value: true, capability_commands: [{ id: capability.id, property: capability.property, value: true }], ui: { target_mode: 'device', command_mode: 'set_state', args_mode: 'json', args_text: JSON.stringify({ command: 'set_state', args }) } } });
          edges.push({ from: 'manual', to: 'action' });
        }
        const result = await client.createWorkflow({ name: name.trim(), definition: { version: 'automation', nodes, edges } });
        if (!result.success) throw new Error(result.error || 'Automation could not be created.');
      }
      await refresh();
      onClose();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create item.'); }
    finally { setSaving(false); }
  };
  const openPairing = async () => {
    try {
      if (!profile || profile.demo) throw new Error('Hardware setup is not available in the demo.');
      const url = new URL(profile.baseUrl);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid server address.');
      await WebBrowser.openBrowserAsync(`${url.origin}${url.pathname.replace(/\/+$/, '')}/devices`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not open device setup.'); }
  };
  return <Sheet visible title={`Add ${kind}`} onClose={() => { if (!saving) onClose(); }}>
    <Text style={styles.label}>Name</Text>
    <TextInput accessibilityLabel={`${kind} name`} value={name} onChangeText={(text) => { setName(text); key.current = createIdempotencyKey(); }} editable={!saving && !createdId} placeholder={`Name your ${kind}`} placeholderTextColor={colors.muted} style={styles.input} />
    {kind === 'device' ? <><Text style={styles.note}>Choose a discovered device to bind, or create an unbound registry entry. Pairing new hardware uses the web setup.</Text><Button title="Open hardware setup" variant="secondary" icon="open-outline" disabled={!profile || profile.demo || offline} onPress={() => void openPairing()} /></> : <Text style={styles.note}>{kind === 'group' ? 'Select the devices in this group.' : 'Optionally choose a device with a writable on/off capability. The new automation starts disabled.'}</Text>}
    <View style={styles.options}>{options.map((device: any) => {
      const id = kind === 'device' ? device.hdpId : kind === 'group' ? device.ersId : device.key;
      if (kind === 'automation' && !capabilitiesForDevice(device.raw).some((item: BasicCapability) => item.writable && item.type === 'binary')) return null;
      const selected = kind === 'device' ? binding === id : ids.includes(id);
      return <Chip key={id} label={device.name || device.displayName || id} selected={selected} onPress={() => {
        if (saving || createdId) return;
        key.current = createIdempotencyKey();
        if (kind === 'device') setBinding(selected ? '' : id);
        else setIds((previous) => selected ? previous.filter((item) => item !== id) : kind === 'automation' ? [id] : [...previous, id]);
      }} />;
    })}</View>
    {kind === 'automation' && !ids.length ? <Text style={styles.note}>Without a device, only a manual trigger is created; add actions in the web editor.</Text> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <Button title={createdId ? 'Retry binding' : `Create ${kind}`} loading={saving} disabled={offline || !client} onPress={() => void save()} />
    {createdId ? <Pressable accessibilityRole="button" onPress={() => { void refresh(); onClose(); }}><Text style={styles.note}>Finish without binding</Text></Pressable> : null}
  </Sheet>;
}

const styles = StyleSheet.create({
  label: { color: colors.text, fontSize: 15, fontWeight: '700' },
  input: { color: colors.text, backgroundColor: colors.surfaceDeep, borderColor: colors.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: spacing.md, minHeight: 48 },
  note: { color: colors.muted, lineHeight: 20 },
  error: { color: colors.danger },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

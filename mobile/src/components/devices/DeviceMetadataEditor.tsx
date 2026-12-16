import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, Chip, Field } from '@/components/ui/primitives';
import { DeviceTagManager } from '@/components/devices/DeviceTagManager';
import { useToast } from '@/components/ui/Toast';
import { collectFavoriteFieldOptionsFromDevice, readFavoriteFieldsFromErsMeta } from '@/shared/core';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';

const same = (a: string[], b: string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const sameOrder = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);
const toggle = (items: string[], item: string) => items.includes(item) ? items.filter((value) => value !== item) : [...items, item];

export function DeviceMetadataEditor({ device, onClose }: { device: any; onClose: () => void }) {
  const { rooms, tags, offline, refresh } = useHomeData();
  const { client } = useSession();
  const toast = useToast();
  const [original, setOriginal] = useState(() => ({
    name: device.name as string,
    room: device.roomId as string,
    tags: device.tags.map((tag: { id: string }) => tag.id) as string[],
    favorites: readFavoriteFieldsFromErsMeta(device.raw) as string[],
  }));
  const [name, setName] = useState(original.name);
  const [room, setRoom] = useState(original.room);
  const [selectedTags, setSelectedTags] = useState(original.tags);
  const [favorites, setFavorites] = useState(original.favorites);
  const [saving, setSaving] = useState(false);
  const [managingTags, setManagingTags] = useState(false);
  const [error, setError] = useState('');
  const fields: string[] = [...new Set([...collectFavoriteFieldOptionsFromDevice(device.raw), ...original.favorites])];

  async function save() {
    if (!client || offline || !device.ersId) { setError('Device settings are unavailable offline.'); return; }
    if (!name.trim()) { setError('Enter a device name.'); return; }
    const changedName = name.trim() !== original.name;
    const changedRoom = room !== original.room;
    const changedTags = !same(selectedTags, original.tags);
    const changedFavorites = !sameOrder(favorites, original.favorites);
    if (!changedName && !changedRoom && !changedTags && !changedFavorites) { onClose(); return; }
    setSaving(true);
    setError('');
    let wrote = false;
    try {
      const current = await client.listErsDevices();
      if (!current.success || !Array.isArray(current.data)) throw new Error(current.error || 'Could not check current device settings.');
      const latest = current.data.find((item: { id: string }) => item.id === device.ersId);
      if (!latest) throw new Error('This device is no longer available.');
      if ((changedName && latest.name !== original.name)
        || (changedRoom && (latest.room_id || '') !== original.room)
        || (changedTags && !same((latest.tags || []).map((tag: { id: string }) => tag.id), original.tags))
        || (changedFavorites && !sameOrder(readFavoriteFieldsFromErsMeta(latest), original.favorites))) {
        throw new Error('Device settings changed elsewhere. Cancel and reopen this editor to load the latest settings.');
      }
      if (changedName || changedRoom || changedFavorites) {
        const oldMap = latest.meta?.map || {};
        const legacyFavorites = Object.fromEntries(
          ['favoriteFields', 'favorite_keys', 'favoriteKeys', 'favorite_field', 'favoriteField', 'favorite_key', 'favoriteKey']
            .filter((key) => Object.prototype.hasOwnProperty.call(oldMap, key)).map((key) => [key, null]),
        );
        const patch = {
          ...(changedName ? { name: name.trim() } : {}),
          ...(changedRoom ? { room_id: room || null } : {}),
          ...(changedFavorites ? { meta: { map: { ...legacyFavorites, favorite_fields: favorites.length ? favorites : null } } } : {}),
        };
        const result = await client.patchErsDevice(device.ersId, patch);
        if (!result.success) throw new Error(`${result.error || 'Could not save device settings.'}${result.networkError ? ' The change may have been saved; cancel and reopen before retrying.' : ''}`);
        wrote = true;
      }
      if (changedTags) {
        const result = await client.setErsDeviceTags(device.ersId, selectedTags);
        if (!result.success) throw new Error(`${result.error || 'Could not save tags.'}${result.networkError ? ' The change may have been saved; cancel and reopen before retrying.' : ''}`);
        wrote = true;
      }
      await refresh();
      toast('Device settings saved.', 'success');
      onClose();
    } catch (reason) {
      let refreshError = '';
      if (wrote) {
        try { await refresh(); } catch { refreshError = ' Device data could not be refreshed.'; }
      }
      setError(`${reason instanceof Error ? reason.message : 'Could not save device settings.'}${wrote ? ' Some changes may already have been saved; cancel and reopen before retrying.' : ''}${refreshError}`);
    } finally {
      setSaving(false);
    }
  }

  return <Card tone="deep" style={styles.card}>
    <Text style={styles.title}>Edit device details</Text>
    <Field label="Device name" value={name} onChangeText={setName} editable={!saving && !offline} />
    <Text style={styles.label}>Room</Text>
    <View style={styles.choices} pointerEvents={saving || offline ? 'none' : 'auto'}>
      <Chip label="No room" selected={!room} onPress={() => setRoom('')} />
      {rooms.map((item) => <Chip key={item.id} label={item.name} selected={room === item.id} onPress={() => setRoom(item.id)} />)}
    </View>
    <Text style={styles.label}>Tags</Text>
    {tags.length ? <View style={styles.choices} pointerEvents={saving || offline ? 'none' : 'auto'}>{tags.map((tag) => <Chip key={tag.id} label={tag.name} selected={selectedTags.includes(tag.id)} onPress={() => setSelectedTags((value) => toggle(value, tag.id))} />)}</View> : <Text style={styles.muted}>No tags available.</Text>}
    {managingTags ? <DeviceTagManager onClose={() => setManagingTags(false)} onCreated={(id) => setSelectedTags((items) => items.includes(id) ? items : [...items, id])} onDeleted={(id) => { setSelectedTags((items) => items.filter((item) => item !== id)); setOriginal((value) => ({ ...value, tags: value.tags.filter((item) => item !== id) })); }} /> : <Button title="Manage tags" variant="secondary" disabled={offline || saving} onPress={() => setManagingTags(true)} />}
    <Text style={styles.label}>Favorite fields</Text>
    {fields.length ? <View style={styles.choices} pointerEvents={saving || offline ? 'none' : 'auto'}>{fields.map((field) => <Chip key={field} label={field.replace(/[_-]+/g, ' ')} selected={favorites.includes(field)} onPress={() => setFavorites((value) => toggle(value, field))} />)}</View> : <Text style={styles.muted}>No device fields available.</Text>}
    {offline ? <Text style={styles.muted}>Reconnect to save changes.</Text> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <Button title="Save device details" loading={saving} disabled={offline || managingTags} onPress={() => void save()} />
    <Button title="Cancel" variant="secondary" disabled={saving || managingTags} onPress={onClose} />
  </Card>;
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  label: { color: colors.text, fontSize: 14, fontWeight: '600' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  error: { color: colors.danger, lineHeight: 20 },
});

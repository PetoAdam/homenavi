import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Field } from '@/components/ui/primitives';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';

export function DeviceTagManager({ onCreated, onDeleted, onClose }: { onCreated: (id: string) => void; onDeleted: (id: string) => void; onClose: () => void }) {
  const { tags, offline, refresh } = useHomeData();
  const { client } = useSession();
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function create() {
    if (!client || offline || busy) return;
    if (!name.trim()) { setError('Enter a tag name.'); return; }
    setBusy(true); setError('');
    let created = false;
    try {
      const result = await client.createErsTag({ name: name.trim() });
      if (!result.success) throw new Error(`${result.error || 'Could not create tag.'}${result.networkError ? ' The tag may have been created; refresh before retrying.' : ''}`);
      created = true;
      if (typeof result.data?.id !== 'string' || !result.data.id) throw new Error('The server did not return the new tag ID.');
      onCreated(result.data.id);
      setName('');
      await refresh();
    } catch (reason) { setError(`${reason instanceof Error ? reason.message : 'Could not create tag.'}${created ? ' The tag may have been created; refresh before retrying.' : ''}`); }
    finally { setBusy(false); }
  }
  async function remove(tag: { id: string; name: string }) {
    if (!client || offline || busy) return;
    setBusy(true); setError('');
    let deleted = false;
    try {
      const result = await client.deleteErsTag(tag.id);
      if (!result.success) throw new Error(`${result.error || 'Could not delete tag.'}${result.networkError ? ' The tag may have been deleted; refresh before retrying.' : ''}`);
      deleted = true;
      onDeleted(tag.id);
      setConfirm(null);
      await refresh();
    } catch (reason) { setError(`${reason instanceof Error ? reason.message : 'Could not delete tag.'}${deleted ? ' The tag was deleted; refresh before retrying.' : ''}`); }
    finally { setBusy(false); }
  }
  return <View style={styles.section}>
    <Text style={styles.title}>Manage tags</Text>
    <Text style={styles.warning}>Creating or deleting a tag changes your home immediately.</Text>
    <Field label="New tag name" value={name} onChangeText={setName} editable={!offline && !busy && Boolean(client)} />
    <Button title="Create tag" variant="secondary" disabled={offline || busy || !client} onPress={() => void create()} />
    {tags.map((tag) => <View key={tag.id} style={styles.section}>
      {confirm?.id === tag.id ? <>
        <Text style={styles.warning}>Delete {tag.name}? This removes it from all devices.</Text>
        <Button title={`Confirm delete ${tag.name}`} variant="danger" disabled={offline || busy || !client} onPress={() => void remove(tag)} />
        <Button title="Cancel tag deletion" variant="secondary" disabled={busy} onPress={() => setConfirm(null)} />
      </> : <Button title={`Delete ${tag.name}`} variant="danger" disabled={offline || busy || !client} onPress={() => setConfirm(tag)} />}
    </View>)}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <Button title="Done managing tags" variant="secondary" disabled={busy} onPress={onClose} />
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  title: { color: colors.text, fontSize: 14, fontWeight: '700' },
  warning: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  error: { color: colors.danger, lineHeight: 20 },
});

import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Card, Chip } from '@/components/ui/primitives';
import { presentationOptions } from '@/shared/core';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';

type Option = { key: string; label: string; options: string[] };

export function DevicePresentationSettings({ device }: { device: any }) {
  const { offline, refresh } = useHomeData();
  const { client } = useSession();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { controls, displays }: { controls: Option[]; displays: Option[] } = presentationOptions(device.raw);

  async function save(kind: 'controls' | 'displays', key: string, value: string) {
    if (!client || offline || !device.ersId || saving) { setError('Device settings are unavailable.'); return; }
    setSaving(true);
    setError('');
    let saved = false;
    try {
      const result = await client.patchErsDevice(device.ersId, { meta: { presentation: { [kind]: { [key]: value || null } } } });
      if (!result.success) throw new Error(`${result.error || 'Could not save presentation.'}${result.networkError ? ' The change may have been saved; refresh before retrying.' : ''}`);
      saved = true;
      await refresh();
    } catch (reason) {
      setError(saved ? 'Presentation saved, but device data could not be refreshed.' : reason instanceof Error ? reason.message : 'Could not save presentation.');
    } finally { setSaving(false); }
  }

  function section(title: string, kind: 'controls' | 'displays', items: Option[]) {
    if (!items.length) return null;
    return <View style={styles.section}>
      <Text style={styles.label}>{title}</Text>
      {items.map((item) => {
        const stored = device.raw?.meta?.presentation?.[kind]?.[item.key];
        const selected = item.options.includes(stored) ? stored : '';
        return <View key={item.key} style={styles.section}>
          <Text style={styles.muted}>{item.label}</Text>
          <View style={styles.choices} pointerEvents={saving || offline || !device.ersId ? 'none' : 'auto'}>
            <Chip label="Integration default" selected={!selected} onPress={() => void save(kind, item.key, '')} />
            {item.options.map((option) => <Chip key={option} label={option.replace(/_/g, ' ')} selected={selected === option} onPress={() => void save(kind, item.key, option)} />)}
          </View>
        </View>;
      })}
    </View>;
  }

  return <Card tone="deep" style={styles.section}>
    <Text style={styles.title}>Presentation</Text>
    {!device.ersId ? <Text style={styles.muted}>Device metadata unavailable.</Text> : null}
    {section('Controls', 'controls', controls)}
    {section('State displays', 'displays', displays)}
    {!controls.length && !displays.length ? <Text style={styles.muted}>No compatible presentation options.</Text> : null}
    {offline ? <Text style={styles.muted}>Reconnect to change presentation.</Text> : null}
    {saving ? <Text style={styles.muted}>Saving…</Text> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
  </Card>;
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  label: { color: colors.text, fontSize: 14, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  error: { color: colors.danger, lineHeight: 20 },
});

import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, Chip, HnSwitch } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { deviceIconOptions } from '@/shared/core';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';

export function DeviceIdentityActions({ device }: { device: any }) {
  const { offline, refresh } = useHomeData();
  const { client } = useSession();
  const toast = useToast();
  const [iconsOpen, setIconsOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [force, setForce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removal, setRemoval] = useState<'confirmed' | 'unknown' | null>(null);
  const [error, setError] = useState('');
  const unavailable = offline || !device.hdpId || !client || Boolean(removal);

  async function saveIcon(key: string) {
    if (!client || unavailable || busy) return;
    setBusy(true); setError('');
    let saved = false;
    try {
      const result = await client.setDeviceIcon(device.hdpId, key === 'auto' ? '' : key);
      if (!result.success) throw new Error(`${result.error || 'Could not change device icon.'}${result.networkError ? ' The change may have been saved; refresh before retrying.' : ''}`);
      saved = true;
      await refresh();
      setIconsOpen(false);
    } catch (reason) { setError(saved ? 'Icon saved, but device data could not be refreshed.' : reason instanceof Error ? reason.message : 'Could not change device icon.'); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!client || unavailable || busy) return;
    setBusy(true); setError('');
    try {
      const result = await client.deleteDevice(device.hdpId, force);
      if (!result.success) {
        if (result.networkError) setRemoval('unknown');
        throw new Error(result.error || 'Could not remove device.');
      }
      setRemoval('confirmed');
      await refresh();
      toast(result.status === 202 ? 'Removal requested; the adapter has not confirmed it yet.' : 'Device removed.', 'success');
      router.back();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not remove device.'); }
    finally { setBusy(false); }
  }
  return <Card tone="deep" style={styles.section}>
    <Text style={styles.title}>Device icon</Text>
    {iconsOpen ? <>
      <View style={styles.choices} pointerEvents={busy || unavailable ? 'none' : 'auto'}>
        {deviceIconOptions.map((item) => <Chip key={item.key} label={item.label} selected={(device.icon || 'auto') === item.key} onPress={() => void saveIcon(item.key)} />)}
      </View>
      <Button title="Cancel icon selection" variant="secondary" disabled={busy} onPress={() => setIconsOpen(false)} />
    </> : <Button title="Change device icon" variant="secondary" disabled={unavailable || busy} onPress={() => setIconsOpen(true)} />}
    {confirm ? <>
      <Text style={styles.warning}>Remove {device.name}? This can affect dashboards and automations and cannot be undone.</Text>
      <View style={styles.row}><Text style={styles.warning}>Force delete</Text><HnSwitch label="Force delete" value={force} disabled={busy || unavailable} onChange={setForce} /></View>
      <Text style={styles.warning}>Force delete bypasses adapter acknowledgements and purges the record immediately. Use only if normal removal is stuck.</Text>
      <Button title={force ? 'Confirm force delete' : 'Confirm delete device'} variant="danger" loading={busy} disabled={unavailable} onPress={() => void remove()} />
      <Button title="Cancel device deletion" variant="secondary" disabled={busy} onPress={() => { setConfirm(false); setForce(false); }} />
    </> : <Button title="Delete device" variant="danger" disabled={unavailable || busy} onPress={() => setConfirm(true)} />}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {removal ? <><Text style={styles.warning}>{removal === 'confirmed' ? 'The removal request succeeded.' : 'Removal could not be confirmed; the device may have been removed.'} Return to the device list and refresh before retrying.</Text><Button title="Back to devices" variant="secondary" onPress={() => router.back()} /></> : null}
  </Card>;
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  warning: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  error: { color: colors.danger, lineHeight: 20 },
});

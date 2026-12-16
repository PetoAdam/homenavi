import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card } from '@/components/ui/primitives';
import { describeManagementLifecycle } from '@/shared/core';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';

type Action = { id: string; label: string; command: string; mode: string; description?: string };
type Pending = { action: Action; corr: string; status: string };
const terminal = new Set(['applied', 'failed', 'rejected', 'timeout', 'unconfirmed']);

export function DeviceMaintenance({ device }: { device: any }) {
  const { offline } = useHomeData();
  const { client } = useSession();
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const actions: Action[] = Array.isArray(device.raw?.managementActions) ? device.raw.managementActions : [];
  const configuration = device.raw?.configuration;
  const result = device.raw?.lastCommandResult;
  const matched = pending && result?.corr && result.corr === pending.corr ? result : null;
  const current = matched && (pending?.status !== 'unconfirmed' || terminal.has(String(matched.status || '').toLowerCase())) ? matched : pending;
  const status = String(current?.status || '').toLowerCase();
  const locked = starting || Boolean(pending?.corr && !terminal.has(status));

  useEffect(() => {
    if (!pending?.corr) return;
    const timer = setTimeout(() => setPending((value) => value?.corr === pending.corr ? { ...value, status: 'unconfirmed' } : value), 190000);
    return () => clearTimeout(timer);
  }, [pending?.corr]);

  async function run(action: Action) {
    if (!client || offline || !device.hdpId || locked) { setError('Maintenance is unavailable.'); return; }
    if (action.command !== 'reconfigure') { setError('This maintenance action is not supported.'); return; }
    setStarting(true);
    setError('');
    setConfirm(null);
    try {
      const response = await client.reconfigureDevice(device.hdpId, { mode: action.mode || '' });
      if (!response.success) throw new Error(`${response.error || 'Could not start maintenance.'}${response.networkError ? ' The action may have started; check the device before retrying.' : ''}`);
      setPending({ action, corr: response.data?.correlation_id || response.data?.correlationId || '', status: response.data?.status || 'queued' });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start maintenance.');
    } finally { setStarting(false); }
  }

  if (!configuration && !actions.length) return null;
  const message = pending ? status === 'unconfirmed' ? { tone: 'error', message: `${pending.action.label} was not confirmed. Check the device before retrying.` } : describeManagementLifecycle(current, pending.action) : null;
  return <Card tone="deep" style={styles.card}>
    <Text style={styles.title}>Configuration and maintenance</Text>
    {configuration ? <Text style={styles.muted}>{configuration.ready ? 'The adapter has reported capabilities or controls for this device.' : configuration.message || 'Device metadata is incomplete.'}</Text> : null}
    {actions.map((action) => <View key={action.id} style={styles.card}>
      {action.description ? <Text style={styles.muted}>{action.description}</Text> : null}
      {confirm?.id === action.id ? <>
        <Text style={styles.muted}>Start {action.label}? This may temporarily interrupt device operation.</Text>
        <Button title={`Confirm ${action.label}`} disabled={offline || locked} onPress={() => void run(action)} />
        <Button title="Cancel maintenance" variant="secondary" disabled={starting} onPress={() => setConfirm(null)} />
      </> : <Button title={action.label} variant="secondary" disabled={offline || locked || !device.hdpId} onPress={() => setConfirm(action)} />}
    </View>)}
    {message ? <Text accessibilityRole={message.tone === 'error' ? 'alert' : undefined} style={message.tone === 'error' ? styles.error : styles.muted}>{message.message}{pending && !pending.corr ? ' No confirmation identifier was returned; check the device before retrying.' : ''}</Text> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
  </Card>;
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  error: { color: colors.danger, lineHeight: 20 },
});

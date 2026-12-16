import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/primitives';
import type { HomenaviClient } from '@/lib/clientTypes';
import { labelForScope } from '@/shared/core';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';

type Consent = { client_id: string; client_name?: string; resource?: string; scopes?: string[] };

export function ConnectedApplications() {
  const { client } = useSession();
  const { offline } = useHomeData();
  const [loaded, setLoaded] = useState<{ client: HomenaviClient; revision: number; consents: Consent[]; error: string } | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const current = loaded?.client === client && loaded.revision === revision && !offline ? loaded : null;
  const loading = Boolean(client && !offline && !current);
  const consents = current?.consents || [];
  useEffect(() => {
    let active = true;
    if (!client || offline) return () => { active = false; };
    void client.listOAuthConsents().then((result) => {
      if (!result.success || !Array.isArray(result.data?.consents)) throw new Error(result.error || 'Could not load connected applications.');
      if (active) setLoaded({ client, revision, consents: result.data.consents, error: '' });
    }).catch((reason) => {
      if (active) setLoaded({ client, revision, consents: [], error: reason instanceof Error ? reason.message : 'Could not load connected applications.' });
    });
    return () => { active = false; };
  }, [client, offline, revision]);

  async function revoke(id: string) {
    if (!client || offline || busy) { setError('Connected applications are unavailable.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await client.revokeOAuthConsent(id);
      if (!result.success) throw new Error(`${result.error || 'Could not disconnect this application.'}${result.networkError ? ' The disconnection may have succeeded; refresh before retrying.' : ''}`);
      setLoaded((value) => value && value.client === client ? { ...value, consents: value.consents.filter((item) => item.client_id !== id) } : value);
      setConfirm(null);
      setNotice('Application disconnected.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not disconnect this application.'); }
    finally { setBusy(false); }
  }

  return <View style={styles.card}>
    {offline || !client ? <Text style={styles.muted}>Reconnect to view connected applications.</Text> : loading ? <Text style={styles.muted}>Loading connected applications…</Text> : !error && !current?.error && !consents.length ? <Text style={styles.muted}>No connected applications.</Text> : null}
    {consents.map((consent) => <View key={`${consent.client_id}:${consent.resource || ''}`} style={styles.item}>
      <Text style={styles.title}>{consent.client_name || 'Connected application'}</Text>
      <Text style={styles.muted}>{consent.client_id}</Text>
      {(consent.scopes || []).map((scope) => <Text style={styles.muted} key={scope}>• {labelForScope(scope)}</Text>)}
      {confirm === consent.client_id ? <>
        <Text style={styles.muted}>Disconnect this application and revoke its access?</Text>
        <Button title={`Confirm disconnect ${consent.client_name || consent.client_id}`} variant="danger" loading={busy} disabled={offline || !client} onPress={() => void revoke(consent.client_id)} />
        <Button title="Cancel disconnection" variant="secondary" disabled={busy} onPress={() => setConfirm(null)} />
      </> : <Button title={`Disconnect ${consent.client_name || consent.client_id}`} variant="secondary" disabled={offline || !client || busy || loading} onPress={() => setConfirm(consent.client_id)} />}
    </View>)}
    {error || current?.error ? <><Text accessibilityRole="alert" style={styles.error}>{error || current?.error}</Text><Button title="Retry connected applications" variant="secondary" disabled={offline || !client || busy} onPress={() => { setError(''); setRevision((value) => value + 1); }} /></> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  item: { gap: spacing.sm },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  error: { color: colors.danger, lineHeight: 20 },
  notice: { color: colors.primaryLight, lineHeight: 20 },
});

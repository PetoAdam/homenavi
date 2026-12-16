import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';

import { Button, Card, Chip, Icon, SearchField } from '@/components/ui/primitives';
import { ProfileAvatar, resolveProfilePictureUrl } from '@/components/profile/ProfileAvatar';
import { Screen } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import type { HomenaviClient, ManagedUser, UserRole, UsersPage } from '@/lib/clientTypes';
import { backToMore, useAccountSwipeBack } from '@/lib/useAccountSwipeBack';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';

type Confirmation = { target: ManagedUser; action: 'role'; role: UserRole } | { target: ManagedUser; action: 'lock'; lock: boolean };
type Result = { client: HomenaviClient; key: string; data?: UsersPage; error?: string };

export default function PeopleScreen() {
  const { client, user, profile, refreshUser, getSessionEpoch } = useSession();
  const { offline } = useHomeData();
  const { swipe, scroll } = useAccountSwipeBack();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sizeMenuOpen, setSizeMenuOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [selected, setSelected] = useState('');
  const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const authorized = user?.role === 'admin' || user?.role === 'resident';
  const key = JSON.stringify([user?.id, query, page, pageSize, revision]);
  const current = result?.client === client && result.key === key && !offline ? result : null;
  const pendingSearch = search.trim() !== query;
  const loading = Boolean(client && !offline && authorized && (!current || pendingSearch));
  const selectedPerson = current?.data?.users.find((person) => person.id === selected);
  const selectedName = selectedPerson ? [selectedPerson.first_name, selectedPerson.last_name].filter(Boolean).join(' ') || selectedPerson.user_name || 'User' : '';
  const roleOptions: UserRole[] = user?.role === 'admin' ? ['user', 'resident', 'admin'] : ['resident'];

  useEffect(() => {
    const next = search.trim();
    if (next === query) return;
    const timer = setTimeout(() => { setPage(1); setQuery(next); setSelected(''); setConfirm(null); setSizeMenuOpen(false); }, 300);
    return () => clearTimeout(timer);
  }, [query, search]);

  useEffect(() => {
    let active = true;
    if (!client || offline || !authorized) return () => { active = false; };
    void client.listUsers({ q: query, page, pageSize }).then((response) => {
      if (!response.success || !Array.isArray(response.data?.users)) throw new Error(response.error || 'Could not load people.');
      if (active) setResult({ client, key, data: response.data });
    }).catch((reason) => { if (active) setResult({ client, key, error: reason instanceof Error ? reason.message : 'Could not load people.' }); });
    return () => { active = false; };
  }, [authorized, client, key, offline, page, pageSize, query]);

  async function apply() {
    if (!client || offline || !authorized || !confirm || busy) { setError('Account management is unavailable.'); return; }
    const action = confirm;
    const epoch = getSessionEpoch();
    if ((action.action === 'lock' && user?.role !== 'admin')
      || (action.action === 'role' && user?.role !== 'admin' && !(action.target.role === 'user' && action.role === 'resident'))) {
      setError('You do not have permission to make this change.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const latest = await client.listUsers({ q: query, page, pageSize });
      if (!latest.success || !Array.isArray(latest.data?.users)) throw new Error(latest.error || 'Could not verify the current account.');
      if (epoch !== getSessionEpoch()) throw new Error('The session changed before the account update.');
      const target = latest.data.users.find((item) => item.id === action.target.id);
      if (!target || (action.action === 'role' && target.role !== action.target.role) || (action.action === 'lock' && target.lockout_enabled !== action.target.lockout_enabled)) {
        setConfirm(null);
        setRevision((value) => value + 1);
        throw new Error('This account changed elsewhere. Review the latest details before trying again.');
      }
      const response = action.action === 'role'
        ? await client.setUserRole(action.target.id, action.role)
        : await client.setUserLockout(action.target.id, action.lock);
      if (!response.success) throw new Error(`${response.error || 'Could not update this account.'}${response.networkError ? ' The change may have succeeded; refresh before retrying.' : ''}`);
      if (epoch !== getSessionEpoch()) throw new Error('The session changed after the account update.');
      setConfirm(null);
      setSelected('');
      setRevision((value) => value + 1);
      if (action.target.id === user?.id) {
        const refreshed = await refreshUser();
        if (!refreshed.ok) throw new Error(`Account updated, but ${refreshed.error || 'your account could not be refreshed.'}`);
      }
      setNotice(action.action === 'role' ? 'Role updated.' : action.lock ? 'Account locked.' : 'Account unlocked.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update this account.'); }
    finally { setBusy(false); }
  }

  const submitSearch = () => { if (busy) return; setPage(1); setQuery(search.trim()); setSelected(''); setConfirm(null); setSizeMenuOpen(false); };
  return <GestureDetector gesture={swipe} touchAction="pan-y"><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.root}><Screen title="People" subtitle="Manage access to your home" refreshable={false} showRealtime={false} scrollGesture={scroll} headerAccessory={<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={backToMore} style={styles.back}><Icon name="arrow-back" /></Pressable>}>
    {!authorized ? <Text style={styles.muted}>You do not have permission to view people.</Text> : offline || !client ? <Text style={styles.muted}>Reconnect to manage people. Account details are not stored offline.</Text> : <>
      <View style={styles.content}>
        <SearchField label="Search people" placeholder="Search by name or email" value={search} onChangeText={(value) => { setSearch(value); setError(''); setNotice(''); }} onSubmitEditing={submitSearch} editable={!busy} clearAction={() => setSearch('')} />
        <View style={styles.listHeader}>
          <View style={styles.countRow}>{loading ? <ActivityIndicator size="small" color={colors.primaryLight} /> : null}<Text accessibilityLiveRegion="polite" style={styles.count}>{loading ? 'Searching…' : current?.error ? 'People unavailable' : `${current?.data?.total || 0} ${current?.data?.total === 1 ? 'person' : 'people'}`}</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Results per page" accessibilityState={{ expanded: sizeMenuOpen, disabled: busy || loading }} disabled={busy || loading} onPress={() => setSizeMenuOpen((value) => !value)} style={styles.pageSizeButton}><Text style={styles.pageSizeText}>{pageSize} / page</Text><Icon name={sizeMenuOpen ? 'chevron-up' : 'chevron-down'} size={15} color={colors.muted} /></Pressable>
        </View>
        {sizeMenuOpen ? <View style={styles.choices}>{[10, 20, 50, 100].map((size) => <Chip key={size} label={String(size)} selected={pageSize === size} disabled={busy || loading} onPress={() => { setPage(1); setPageSize(size); setSelected(''); setConfirm(null); setSizeMenuOpen(false); }} />)}</View> : null}
        {current?.error && !pendingSearch ? <><Text accessibilityRole="alert" style={styles.error}>{current.error}</Text><Button title="Retry people" variant="secondary" onPress={() => setRevision((value) => value + 1)} /></> : null}
        {current?.data?.users.length ? <Card style={styles.list}>
          {current.data.users.map((person, index) => {
            const name = [person.first_name, person.last_name].filter(Boolean).join(' ') || person.user_name || 'User';
            const photo = resolveProfilePictureUrl(person.profile_picture_url, profile?.baseUrl);
            return <View key={person.id} style={index > 0 ? styles.rowBorder : undefined}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${person.role}, ${person.lockout_enabled ? 'locked' : 'active'}`} accessibilityHint="Opens account details" accessibilityState={{ disabled: busy || loading }} disabled={busy || loading} onPress={() => { setSelected(person.id); setConfirm(null); setError(''); }} style={({ pressed }) => [styles.person, (pressed || loading) && styles.pressed]}>
                <ProfileAvatar uri={photo} firstName={person.first_name} lastName={person.last_name} userName={person.user_name} label={`${name} profile photo`} retryKey={revision} />
                <View style={styles.flex}><Text numberOfLines={1} style={styles.title}>{name}</Text><Text numberOfLines={1} style={styles.muted}>{person.email || `@${person.user_name}`}</Text></View>
                <View style={styles.trailing}><Text style={[styles.role, person.lockout_enabled && styles.locked]}>{person.lockout_enabled ? 'Locked' : person.role}</Text><Icon name="chevron-forward" size={17} color={colors.muted} /></View>
              </Pressable>
            </View>;
          })}
        </Card> : null}
        {!loading && current?.data && !current.data.users.length ? <View style={styles.empty}><Icon name="search-outline" size={24} color={colors.muted} /><Text style={styles.title}>No people found</Text><Text style={styles.muted}>Try another name or email.</Text></View> : null}
        {!loading && current?.data && current.data.total_pages > 1 ? <View style={styles.pagination}>
          <Button title="Previous" variant="secondary" disabled={page <= 1 || busy} onPress={() => { setPage((value) => value - 1); setSelected(''); setConfirm(null); }} />
          <Text style={styles.muted}>Page {current.data.page} of {current.data.total_pages}</Text>
          <Button title="Next" variant="secondary" disabled={page >= current.data.total_pages || busy} onPress={() => { setPage((value) => value + 1); setSelected(''); setConfirm(null); }} />
        </View> : null}
        {error && !selectedPerson ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
      </View>
      <Sheet visible={Boolean(selectedPerson)} title={selectedName || 'Account'} subtitle={selectedPerson?.user_name ? `@${selectedPerson.user_name}` : undefined} dismissDisabled={busy} onClose={() => { setSelected(''); setConfirm(null); setError(''); }}>
        {selectedPerson ? <>
          <Card tone="deep" style={styles.details}>
            <View style={styles.identity}>
              <ProfileAvatar uri={resolveProfilePictureUrl(selectedPerson.profile_picture_url, profile?.baseUrl)} firstName={selectedPerson.first_name} lastName={selectedPerson.last_name} userName={selectedPerson.user_name} size={56} radius={19} label={`${selectedName} profile photo`} retryKey={revision} />
              <View style={styles.flex}><Text style={styles.title}>{selectedPerson.email}</Text><Text style={styles.muted}>{selectedPerson.email_confirmed ? 'Email verified' : 'Email unverified'} · {selectedPerson.lockout_enabled ? 'Locked' : 'Active'}</Text></View>
            </View>
            {user?.role === 'admin' || (user?.role === 'resident' && selectedPerson.role === 'user') ? <>
              <Text style={styles.label}>Role</Text>
              <View style={styles.choices}>{roleOptions.map((role) => <Chip key={role} label={role} selected={selectedPerson.role === role} disabled={busy} onPress={() => { if (selectedPerson.role !== role) setConfirm({ target: selectedPerson, action: 'role', role }); }} />)}</View>
            </> : <Text style={styles.muted}>Role: {selectedPerson.role}</Text>}
            {user?.role === 'admin' ? <Button title={selectedPerson.lockout_enabled ? 'Unlock account' : 'Lock account'} icon={selectedPerson.lockout_enabled ? 'lock-open-outline' : 'lock-closed-outline'} variant="secondary" disabled={busy} onPress={() => setConfirm({ target: selectedPerson, action: 'lock', lock: !selectedPerson.lockout_enabled })} /> : null}
          </Card>
          {confirm?.target.id === selectedPerson.id ? <Card tone="danger" style={styles.details}>
            <Text style={styles.confirmTitle}>{confirm.action === 'role' ? `Change ${selectedName}'s role to ${confirm.role}?` : `${confirm.lock ? 'Lock' : 'Unlock'} ${selectedName}'s account?`}</Text>
            {selectedPerson.id === user?.id ? <Text style={styles.muted}>This affects your own access.</Text> : null}
            <Button title="Confirm account change" variant="danger" loading={busy} onPress={() => void apply()} />
            <Button title="Cancel account change" variant="secondary" disabled={busy} onPress={() => setConfirm(null)} />
          </Card> : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        </> : null}
      </Sheet>
    </>}
  </Screen></KeyboardAvoidingView></GestureDetector>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  back: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  content: { gap: spacing.md },
  list: { padding: 0, overflow: 'hidden' },
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 38 },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  count: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  pageSizeButton: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingLeft: spacing.md },
  pageSizeText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.borderSoft },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 78, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  pressed: { opacity: 0.72 },
  flex: { flex: 1, minWidth: 0 },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  role: { color: colors.primaryLight, backgroundColor: colors.primarySurface, fontSize: 11, fontWeight: '700', overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, textTransform: 'capitalize' },
  locked: { color: colors.danger, backgroundColor: colors.dangerSurface },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  label: { color: colors.text, fontSize: 14, fontWeight: '700' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  details: { gap: spacing.md },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  confirmTitle: { color: colors.text, fontSize: 15, fontWeight: '700', lineHeight: 21 },
  empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxxl },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  error: { color: colors.danger, lineHeight: 20 },
  notice: { color: colors.primaryLight, lineHeight: 20 },
});

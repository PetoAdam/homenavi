import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, HnSwitch, Icon, IconBubble, IconName } from '@/components/ui/primitives';
import { Screen } from '@/components/ui/Screen';
import { useToast } from '@/components/ui/Toast';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';
import { formatFreshness } from '@/shared/core';

function Row({ icon, title, detail, onPress, external = false, disabled = false }: { icon: IconName; title: string; detail: string; onPress: () => void; external?: boolean; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole={external ? 'link' : 'button'} accessibilityHint={external ? 'Opens in your browser' : undefined} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.row, disabled && styles.pressed, pressed && styles.pressed]}>
      <IconBubble name={icon} />
      <View style={styles.flex}><Text style={styles.title}>{title}</Text><Text style={styles.detail}>{detail}</Text></View>
      <Icon name={external ? 'open-outline' : 'chevron-forward'} size={18} color={colors.muted} />
    </Pressable>
  );
}

export default function MoreScreen() {
  const { profile, user, signOut, changeServer, offlineCache, offlineCacheEnabled, offlineStorageEnabled, offlineCacheError, offlineCacheBusy, prepareOfflineCache, clearOfflineCache, setOfflineStorageEnabled, retry, status } = useSession();
  const { integrations, offline, cacheSavedAt, cacheBytes, cacheError } = useHomeData();
  const toast = useToast();
  const openWeb = async (path: string) => {
    if (profile?.demo) {
      Alert.alert('Demo home', 'This destination opens in the HomeNavi web app on a real server.');
      return;
    }
    if (!profile?.baseUrl) {
      toast('The server address is unavailable.', 'error');
      return;
    }
    try {
      await WebBrowser.openBrowserAsync(`${profile.baseUrl}${path}`);
    } catch {
      toast('The browser could not be opened.', 'error');
    }
  };
  const openLegalPage = async (page: 'privacy' | 'terms') => {
    try {
      await WebBrowser.openBrowserAsync(`https://www.homenavi.org/${page}`);
    } catch {
      toast('The browser could not be opened.', 'error');
    }
  };
  const confirm = (title: string, message: string, action: () => void) => Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: title, style: 'destructive', onPress: action }]);
  return (
    <Screen title="More">
      <Card style={styles.group}>
        <Row icon="map-outline" title="Home map" detail="Rooms and devices" onPress={() => router.navigate('/map')} />
        <Row icon="person-circle-outline" title="Profile & settings" detail={user?.email || 'Account preferences'} onPress={() => openWeb('/profile')} external disabled={offline} />
        {user?.role === 'admin' ? <Row icon="people-outline" title="People" detail="Users and roles" onPress={() => openWeb('/users')} external disabled={offline} /> : null}
        {user?.role === 'admin' ? <Row icon="construct-outline" title="Manage integrations" detail="Administrator tools" onPress={() => openWeb('/admin/integrations')} external disabled={offline} /> : null}
        <Row icon="information-circle-outline" title="About HomeNavi" detail={`App ${Constants.expoConfig?.version || '1.0.0'}${profile?.version ? ` · Server ${profile.version}` : ''}`} onPress={() => openWeb('/about')} external disabled={offline} />
      </Card>
      <Text accessibilityRole="header" style={styles.section}>Privacy & terms</Text>
      <Card style={styles.group}>
        <Row icon="shield-outline" title="Privacy information (draft)" detail="Project information · server operators may provide their own notice" onPress={() => void openLegalPage('privacy')} external />
        <Row icon="document-text-outline" title="Terms information (draft)" detail="Project information · opens in browser" onPress={() => void openLegalPage('terms')} external />
      </Card>
      <Text accessibilityRole="header" style={styles.section}>Integrations</Text>
      <Card style={styles.group}>
        {offline ? <Text style={styles.empty}>Integrations are unavailable offline.</Text> : integrations.length ? integrations.map((integration: any) => <Row key={integration.id} icon="extension-puzzle-outline" title={integration.display_name || integration.id} detail="Opens in browser · sign-in may be required" onPress={() => void openWeb(`/apps/${encodeURIComponent(integration.id)}`)} external />) : <Text style={styles.empty}>No integrations are installed.</Text>}
      </Card>
      <Text accessibilityRole="header" style={styles.section}>Account</Text>
      <Card style={styles.group}>
        <View style={styles.account}><Text style={styles.detail}>Signed in to</Text><Text style={styles.title}>{profile?.demo ? 'Demo home · sample data' : profile?.baseUrl}</Text></View>
        <Row icon="swap-horizontal-outline" title="Switch server" detail="Connect to another HomeNavi home" onPress={() => confirm('Switch server', 'You will be signed out of this home.', () => void changeServer())} />
        <Row icon="log-out-outline" title="Sign out" detail={user?.email || user?.user_name || 'This account'} onPress={() => confirm('Sign out', 'You will need to sign in again to control this home.', () => void signOut())} />
      </Card>
      <Text accessibilityRole="header" style={styles.section}>Offline home</Text>
      <Card style={styles.offlineCard}>
        <View style={styles.offlineHeading}>
          <Text style={[styles.title, styles.flex]}>{profile?.demo ? 'Demo data is not saved' : Platform.OS === 'web' ? 'Offline storage unavailable on web' : offlineStorageEnabled === false ? 'Offline storage off' : offlineCacheError && !offlineCache ? 'Offline storage needs attention' : offlineCacheEnabled ? 'Offline storage active' : 'Preparing offline storage'}</Text>
          {!profile?.demo && Platform.OS !== 'web' ? <HnSwitch label="Save home data for offline use" value={offlineStorageEnabled === true} disabled={offlineStorageEnabled === null} busy={offlineCacheBusy} onChange={(enabled) => { void setOfflineStorageEnabled(enabled).then((result) => { if (!result.ok) toast(result.error || 'Offline storage setting could not be changed.', 'error'); }); }} /> : null}
        </View>
        <Text style={styles.detail}>{profile?.demo ? 'The demo uses sample data that resets on restart. Connect to a real HomeNavi server to use offline storage.' : Platform.OS === 'web' ? 'Offline storage is available on native devices, including Expo Go, but not in the web preview.' : 'Saved home data is read-only offline and stored on this device without additional encryption. Turning this off removes saved data.'}</Text>
        {!offlineCache && offlineStorageEnabled === true && (offlineCacheEnabled || offlineCacheError) && status === 'ready' && !profile?.demo && Platform.OS !== 'web' ? <Button title="Retry offline storage" variant="secondary" loading={offlineCacheBusy} onPress={() => { void prepareOfflineCache().then((result) => { if (!result.ok) toast(result.error || 'Offline storage could not be opened.', 'error'); }); }} /> : null}
        {offlineStorageEnabled === null && offlineCacheError && status === 'ready' && !profile?.demo && Platform.OS !== 'web' ? <Button title="Retry storage settings" variant="secondary" onPress={() => void retry()} /> : null}
        {offlineStorageEnabled === false && offlineCacheError && status === 'ready' ? <Button title="Retry clearing saved data" variant="secondary" loading={offlineCacheBusy} onPress={() => { void setOfflineStorageEnabled(false).then((result) => { if (!result.ok) toast(result.error || 'Saved data could not be cleared.', 'error'); }); }} /> : null}
        {offlineCache ? <Text style={styles.detail}>{cacheSavedAt ? `${formatFreshness(cacheSavedAt)} · ${(cacheBytes / 1024).toFixed(1)} KB of saved data` : 'Waiting for home data to be saved.'}</Text> : null}
        {offlineStorageEnabled === true && offlineCacheEnabled ? <Button title="Clear offline data" variant="danger" loading={offlineCacheBusy} onPress={() => confirm('Clear offline data', 'This removes saved data from this device. It will be saved again while you are signed in.', () => { void clearOfflineCache().then((result) => toast(result.ok ? 'Offline data cleared.' : result.error || 'Offline data could not be cleared.', result.ok ? 'success' : 'error')); })} /> : null}
        {offlineCacheError || cacheError ? <Text accessibilityRole="alert" style={styles.offlineError}>{offlineCacheError || cacheError}</Text> : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  group: { padding: 0, overflow: 'hidden' },
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  detail: { color: colors.muted, fontSize: 13, marginTop: 3 },
  section: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginTop: spacing.xxl, marginBottom: spacing.md },
  empty: { color: colors.muted, fontSize: 14, padding: spacing.lg },
  account: { padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  offlineCard: { gap: spacing.sm },
  offlineHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  offlineError: { color: colors.danger, lineHeight: 20 },
});

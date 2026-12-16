import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProfileDisclosure } from '@/components/profile/ProfileDisclosure';
import { Button, Card, HnSwitch, Icon, IconBubble } from '@/components/ui/primitives';
import { Screen } from '@/components/ui/Screen';
import { responsiveColumnCount } from '@/components/ui/ResponsiveGrid';
import { useToast } from '@/components/ui/Toast';
import { backToMore, useAccountSwipeBack } from '@/lib/useAccountSwipeBack';
import { formatFreshness } from '@/shared/core';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';

export default function SettingsScreen() {
  const { profile, user, signOut, changeServer, offlineCache, offlineCacheEnabled, offlineStorageEnabled, offlineCacheError, offlineCacheBusy, prepareOfflineCache, clearOfflineCache, setOfflineStorageEnabled, retry, status } = useSession();
  const { cacheSavedAt, cacheBytes, cacheError } = useHomeData();
  const { swipe, scroll } = useAccountSwipeBack();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = responsiveColumnCount(width - insets.left - insets.right - spacing.lg * 2) > 1;
  const toast = useToast();
  const [confirm, setConfirm] = useState<'clear' | 'server' | 'signout' | null>(null);
  const [accountBusy, setAccountBusy] = useState(false);
  const storageStatus = profile?.demo ? 'Demo data is not saved' : Platform.OS === 'web' ? 'Unavailable in this preview' : offlineStorageEnabled === false ? 'Off' : offlineCacheError && !offlineCache ? 'Needs attention' : offlineCacheEnabled ? 'On' : 'Preparing';

  const openLegalPage = async (page: 'privacy' | 'terms') => {
    try { await WebBrowser.openBrowserAsync(`https://www.homenavi.org/${page}`); }
    catch { toast('The browser could not be opened.', 'error'); }
  };
  const endSession = async (action: 'server' | 'signout') => {
    if (accountBusy) return;
    setAccountBusy(true);
    try {
      if (action === 'server') await changeServer();
      else if (!await signOut()) toast('Sign out could not be completed.', 'error');
    } catch (reason) { toast(reason instanceof Error ? reason.message : 'Account action failed.', 'error'); }
    finally { setAccountBusy(false); }
  };
  const clearData = async () => {
    try {
      const result = await clearOfflineCache();
      setConfirm(null);
      toast(result.ok ? 'Offline data cleared.' : result.error || 'Offline data could not be cleared.', result.ok ? 'success' : 'error');
    } catch (reason) { toast(reason instanceof Error ? reason.message : 'Offline data could not be cleared.', 'error'); }
  };
  return <GestureDetector gesture={swipe} touchAction="pan-y"><View style={styles.root}><Screen title="Settings" subtitle="Your home and preferences" refreshable={false} showRealtime={false} scrollGesture={scroll} headerAccessory={<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={backToMore} style={styles.back}><Icon name="arrow-back" /></Pressable>}>
    <View style={[styles.content, wide && styles.wide]}>
      <View style={wide ? styles.column : undefined}>
        <Text accessibilityRole="header" style={[styles.section, styles.homeSection]}>Your home</Text>
        <Card style={styles.card}>
          <View style={styles.heading}>
            <IconBubble name="home-outline" />
            <View style={styles.flex}>
              <Text style={styles.title}>{profile?.demo ? 'Demo home' : profile?.displayName || 'HomeNavi server'}</Text>
              <Text style={styles.detail}>{profile?.demo ? 'Sample data' : profile?.baseUrl || 'Server address unavailable'}</Text>
              <Text style={styles.detail}>{user?.email || user?.user_name || 'This account'}</Text>
            </View>
          </View>
          {confirm === 'server' || confirm === 'signout' ? <>
            <Text style={styles.detail}>{confirm === 'server' ? 'You will be signed out of this home.' : 'You will need to sign in again to control this home.'}</Text>
            <Button title={confirm === 'server' ? 'Confirm switch server' : 'Confirm sign out'} variant="danger" loading={accountBusy} onPress={() => void endSession(confirm)} />
            <Button title={confirm === 'server' ? 'Cancel switching server' : 'Cancel sign out'} variant="secondary" disabled={accountBusy} onPress={() => setConfirm(null)} />
          </> : <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={() => setConfirm('server')} style={({ pressed }) => [styles.action, pressed && styles.pressed]}><Text style={styles.actionText}>Switch server</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={() => setConfirm('signout')} style={({ pressed }) => [styles.action, styles.dangerAction, pressed && styles.pressed]}><Text style={[styles.actionText, styles.dangerText]}>Sign out</Text></Pressable>
          </View>}
        </Card>
      </View>
      <View style={[styles.details, wide && styles.column]}>
        <Text accessibilityRole="header" style={[styles.section, wide && styles.firstSection]}>Home data</Text>
        {offlineCacheError || cacheError ? <Text accessibilityRole="alert" style={styles.error}>{offlineCacheError || cacheError}</Text> : null}
        <ProfileDisclosure title="Offline storage" detail={storageStatus} icon="cloud-offline-outline">
          <View style={styles.heading}>
            <Text style={[styles.title, styles.flex]}>{storageStatus}</Text>
            {!profile?.demo && Platform.OS !== 'web' ? <HnSwitch label="Save home data for offline use" value={offlineStorageEnabled === true} disabled={offlineStorageEnabled === null} busy={offlineCacheBusy} onChange={(enabled) => { void setOfflineStorageEnabled(enabled).then((result) => { if (!result.ok) toast(result.error || 'Offline storage setting could not be changed.', 'error'); }).catch((reason: unknown) => toast(reason instanceof Error ? reason.message : 'Offline storage setting could not be changed.', 'error')); }} /> : null}
          </View>
          <Text style={styles.detail}>{profile?.demo ? 'The demo uses sample data that resets on restart. Connect to a real HomeNavi server to use offline storage.' : Platform.OS === 'web' ? 'Offline storage is available on native devices, but not in this preview.' : 'Saved home data is read-only offline and stored on this device without additional encryption. Turning this off removes saved data.'}</Text>
          {!offlineCache && offlineStorageEnabled === true && (offlineCacheEnabled || offlineCacheError) && status === 'ready' && !profile?.demo && Platform.OS !== 'web' ? <Button title="Retry offline storage" variant="secondary" loading={offlineCacheBusy} onPress={() => { void prepareOfflineCache().then((result) => { if (!result.ok) toast(result.error || 'Offline storage could not be opened.', 'error'); }).catch((reason: unknown) => toast(reason instanceof Error ? reason.message : 'Offline storage could not be opened.', 'error')); }} /> : null}
          {offlineStorageEnabled === null && offlineCacheError && status === 'ready' && !profile?.demo && Platform.OS !== 'web' ? <Button title="Retry storage settings" variant="secondary" onPress={() => { void retry().catch((reason: unknown) => toast(reason instanceof Error ? reason.message : 'Storage settings could not be refreshed.', 'error')); }} /> : null}
          {offlineStorageEnabled === false && offlineCacheError && status === 'ready' ? <Button title="Retry clearing saved data" variant="secondary" loading={offlineCacheBusy} onPress={() => { void setOfflineStorageEnabled(false).then((result) => { if (!result.ok) toast(result.error || 'Saved data could not be cleared.', 'error'); }).catch((reason: unknown) => toast(reason instanceof Error ? reason.message : 'Saved data could not be cleared.', 'error')); }} /> : null}
          {offlineCache ? <Text style={styles.detail}>{cacheSavedAt ? `${formatFreshness(cacheSavedAt)} · ${(cacheBytes / 1024).toFixed(1)} KB of saved data` : 'Waiting for home data to be saved.'}</Text> : null}
          {offlineStorageEnabled === true && offlineCacheEnabled ? confirm === 'clear' ? <>
            <Text style={styles.detail}>Remove saved data from this device? It will be saved again while you are signed in.</Text>
            <Button title="Confirm clear offline data" variant="danger" loading={offlineCacheBusy} onPress={() => void clearData()} />
            <Button title="Cancel clearing data" variant="secondary" disabled={offlineCacheBusy} onPress={() => setConfirm(null)} />
          </> : <Button title="Clear offline data" variant="secondary" loading={offlineCacheBusy} onPress={() => setConfirm('clear')} /> : null}
        </ProfileDisclosure>
        <Text accessibilityRole="header" style={styles.section}>Information</Text>
        <ProfileDisclosure title="Privacy & terms" detail="Project notices" icon="shield-outline">
          <Text style={styles.detail}>Project information is in draft. Your server operator may provide a separate privacy notice.</Text>
          <Button title="Privacy information (draft)" variant="secondary" icon="open-outline" onPress={() => void openLegalPage('privacy')} />
          <Button title="Terms information (draft)" variant="secondary" icon="open-outline" onPress={() => void openLegalPage('terms')} />
        </ProfileDisclosure>
      </View>
    </View>
  </Screen></View></GestureDetector>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { gap: spacing.md },
  wide: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { flex: 1, minWidth: 0 },
  details: { gap: spacing.sm },
  flex: { flex: 1, minWidth: 0 },
  section: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginTop: spacing.md },
  homeSection: { marginBottom: spacing.sm },
  firstSection: { marginTop: spacing.md },
  card: { gap: spacing.md },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  actionText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  dangerAction: { borderColor: colors.dangerBorder, backgroundColor: colors.dangerSurface },
  dangerText: { color: colors.danger },
  pressed: { opacity: 0.72 },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  detail: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  error: { color: colors.danger, lineHeight: 20 },
});

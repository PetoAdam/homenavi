import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Card, Icon, IconBubble, IconName } from '@/components/ui/primitives';
import { Screen } from '@/components/ui/Screen';
import { useToast } from '@/components/ui/Toast';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';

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
  const { profile, user } = useSession();
  const { integrations, offline } = useHomeData();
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
  return (
    <Screen title="More">
      <Card style={styles.group}>
        <Row icon="person-circle-outline" title="Profile" detail={user?.email || 'Account details and security'} onPress={() => router.push('/profile')} />
        <Row icon="settings-outline" title="Settings" detail="Offline storage, account and privacy" onPress={() => router.push('/settings')} />
        {user?.role === 'admin' || user?.role === 'resident' ? <Row icon="people-outline" title="People" detail="Users and roles" onPress={() => router.push('/people')} /> : null}
        {user?.role === 'admin' ? <Row icon="construct-outline" title="Manage integrations" detail="Administrator tools" onPress={() => openWeb('/admin/integrations')} external disabled={offline} /> : null}
        <Row icon="information-circle-outline" title="About HomeNavi" detail={`App ${Constants.expoConfig?.version || '1.0.0'}${profile?.version ? ` · Server ${profile.version}` : ''}`} onPress={() => openWeb('/about')} external disabled={offline} />
      </Card>
      <Text accessibilityRole="header" style={styles.section}>Integrations</Text>
      <Card style={styles.group}>
        {offline ? <Text style={styles.empty}>Integrations are unavailable offline.</Text> : integrations.length ? integrations.map((integration: any) => <Row key={integration.id} icon="extension-puzzle-outline" title={integration.display_name || integration.id} detail="Opens in browser · sign-in may be required" onPress={() => void openWeb(`/apps/${encodeURIComponent(integration.id)}`)} external />) : <Text style={styles.empty}>No integrations are installed.</Text>}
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
});

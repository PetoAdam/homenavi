import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProfileIdentity } from '@/components/profile/ProfileIdentity';
import { ProfileSecurity } from '@/components/profile/ProfileSecurity';
import { ConnectedApplications } from '@/components/profile/ConnectedApplications';
import { ProfileDisclosure } from '@/components/profile/ProfileDisclosure';
import { Icon } from '@/components/ui/primitives';
import { Screen } from '@/components/ui/Screen';
import { responsiveColumnCount } from '@/components/ui/ResponsiveGrid';
import { backToMore, useAccountSwipeBack } from '@/lib/useAccountSwipeBack';
import { colors, spacing } from '@/theme/tokens';

export default function ProfileScreen() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { swipe, scroll } = useAccountSwipeBack();
  const wide = responsiveColumnCount(width - insets.left - insets.right - spacing.lg * 2) > 1;
  return <GestureDetector gesture={swipe} touchAction="pan-y"><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.root}><Screen title="Profile" subtitle="Account details and security" refreshable={false} showRealtime={false} scrollGesture={scroll} headerAccessory={<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={backToMore} style={styles.back}><Icon name="arrow-back" /></Pressable>}>
    <View style={[styles.content, wide && styles.wide]}>
      <View style={wide ? styles.column : undefined}><ProfileIdentity /></View>
      <View style={[styles.details, wide && styles.column]}>
        <Text accessibilityRole="header" style={[styles.section, wide && styles.firstSection]}>Security</Text>
        <ProfileSecurity />
        <Text accessibilityRole="header" style={styles.section}>Connections</Text>
        <ProfileDisclosure title="Connected applications" detail="Manage app access" icon="apps-outline"><ConnectedApplications /></ProfileDisclosure>
      </View>
    </View>
  </Screen></KeyboardAvoidingView></GestureDetector>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { gap: spacing.md },
  wide: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { flex: 1, minWidth: 0 },
  details: { gap: spacing.md },
  section: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginTop: spacing.md },
  firstSection: { marginTop: 0 },
});

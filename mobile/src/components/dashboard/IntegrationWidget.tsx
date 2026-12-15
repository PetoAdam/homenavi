import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { Button, Icon } from '@/components/ui/primitives';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';

export function IntegrationWidget({ name }: { name: string }) {
  const { profile } = useSession();
  const { offline } = useHomeData();
  const [error, setError] = useState('');
  const open = async () => {
    try {
      if (!profile || profile.demo || offline) return;
      const url = new URL(profile.baseUrl);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid server URL');
      setError('');
      await WebBrowser.openBrowserAsync(`${url.origin}${url.pathname.replace(/\/+$/, '')}`);
    } catch {
      setError('Could not open the web dashboard.');
    }
  };
  return (
    <View style={styles.gap}>
      <View style={styles.heading}><Icon name="extension-puzzle-outline" size={18} color={colors.primaryLight} /><Text accessibilityRole="header" style={styles.title}>{name}</Text></View>
      <Text style={styles.muted}>This integration widget is available in the web dashboard. You may need to sign in separately in your browser.</Text>
      {profile?.demo ? <Text style={styles.muted}>The web dashboard is not available in demo mode.</Text> : offline ? <Text style={styles.muted}>Connect to the server to open the web dashboard.</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <Button title="Open web dashboard" icon="open-outline" variant="secondary" disabled={!profile || profile.demo || offline} onPress={() => void open()} />
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing.md },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { color: colors.text, fontSize: 15, fontWeight: '800', flexShrink: 1 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  error: { color: colors.danger },
});

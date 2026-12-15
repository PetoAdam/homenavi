import { StyleSheet, Text, View } from 'react-native';

import { Card, SkeletonBlock } from '@/components/ui/primitives';
import { colors, spacing } from '@/theme/tokens';

function CardSkeleton() {
  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <SkeletonBlock width={38} height={38} radius={13} />
        <View style={styles.lines}><SkeletonBlock width="70%" /><SkeletonBlock width="45%" /></View>
        <SkeletonBlock width={40} height={24} radius={12} />
      </View>
      <View style={styles.divider} />
      <View style={styles.row}><SkeletonBlock width="35%" height={18} /><SkeletonBlock width="35%" height={18} /></View>
    </Card>
  );
}

export function LoadingSkeleton({ variant, label }: { variant: 'home' | 'list' | 'map'; label: string }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={`Loading ${label}`} style={styles.root}>
      <Text style={styles.visuallyHidden}>Loading {label}</Text>
      {variant === 'home' ? (
        <>
          <SkeletonBlock width="68%" height={28} />
          <SkeletonBlock width="34%" height={14} />
          <Card style={styles.weather}><SkeletonBlock width="35%" /><SkeletonBlock width={96} height={40} /><View style={styles.row}><SkeletonBlock width="28%" height={20} /><SkeletonBlock width="28%" height={20} /><SkeletonBlock width="28%" height={20} /></View></Card>
        </>
      ) : null}
      {variant === 'list' ? (
        <>
          <SkeletonBlock height={46} radius={14} />
          <View style={styles.row}><SkeletonBlock width={76} height={40} radius={20} /><SkeletonBlock width={96} height={40} radius={20} /><SkeletonBlock width={76} height={40} radius={20} /></View>
        </>
      ) : null}
      {variant === 'map' ? <Card style={styles.map}><SkeletonBlock height={190} radius={14} /></Card> : null}
      <CardSkeleton />
      <CardSkeleton />
      {variant !== 'map' ? <CardSkeleton /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  card: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  lines: { flex: 1, gap: 9 },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.07)' },
  weather: { gap: spacing.xl, minHeight: 190, backgroundColor: '#343e45' },
  map: { padding: spacing.md },
  visuallyHidden: { position: 'absolute', width: 1, height: 1, opacity: 0, color: colors.text },
});

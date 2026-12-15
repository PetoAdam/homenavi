import { StyleSheet, Text } from 'react-native';

import type { CacheDomain } from '@/lib/offlineCacheTypes';
import { formatFreshness } from '@/shared/core';
import { useHomeData } from '@/state/HomeDataProvider';
import { colors, spacing } from '@/theme/tokens';

export function CacheAge({ domains }: { domains: { domain: CacheDomain; label: string }[] }) {
  const { usingOfflineCache, cacheTimes, domainErrors } = useHomeData();
  if (!usingOfflineCache && !domains.some(({ domain }) => domainErrors?.[domain])) return null;
  const labels = domains.filter(({ domain }) => usingOfflineCache || domainErrors?.[domain]).map(({ domain, label }) => `${label}: ${cacheTimes?.[domain] ? formatFreshness(cacheTimes[domain]).replace('Updated ', '') : 'unavailable'}`);
  return <Text style={styles.text}>{usingOfflineCache ? 'Saved' : 'Last known'} · {labels.join(' · ')}</Text>;
}

const styles = StyleSheet.create({ text: { color: colors.muted, fontSize: 12, lineHeight: 18, marginBottom: spacing.sm } });

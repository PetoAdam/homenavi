import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme/tokens';

export function resolveProfilePictureUrl(value: string | null | undefined, baseUrl: string | undefined) {
  if (!value || !baseUrl) return '';
  try {
    const url = new URL(value, `${baseUrl.replace(/\/+$/, '')}/`);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.toString() : '';
  } catch { return ''; }
}

export function ProfileAvatar({ uri, firstName, lastName, userName, size = 48, radius = 16, label, retryKey = 0, onImageError }: { uri: string; firstName?: string; lastName?: string; userName?: string; size?: number; radius?: number; label: string; retryKey?: number; onImageError?: (uri: string) => void }) {
  const [failure, setFailure] = useState<{ uri: string; retryKey: number } | null>(null);
  const initials = `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase() || userName?.slice(0, 2).toUpperCase() || '?';
  const dimensions = { width: size, height: size, borderRadius: radius };
  if (uri && (failure?.uri !== uri || failure.retryKey !== retryKey)) {
    return <Image accessibilityLabel={label} source={{ uri }} onError={() => { setFailure({ uri, retryKey }); onImageError?.(uri); }} style={[styles.avatar, dimensions]} />;
  }
  return <View accessibilityLabel={uri ? `${label} unavailable` : undefined} style={[styles.avatar, dimensions]}><Text style={[styles.initials, { fontSize: Math.round(size * 0.36) }]}>{initials}</Text></View>;
}

const styles = StyleSheet.create({
  avatar: { backgroundColor: colors.primarySurface, alignItems: 'center', justifyContent: 'center' },
  initials: { color: colors.primaryLight, fontWeight: '800' },
});

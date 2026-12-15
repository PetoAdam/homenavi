import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Polygon } from 'react-native-svg';
import { router } from 'expo-router';

import { Icon } from '@/components/ui/primitives';
import { useHomeData } from '@/state/HomeDataProvider';
import { colors, radii, spacing } from '@/theme/tokens';

const PREVIEW_HEIGHT = 190;

export function MapWidget({ settings }: { settings: Record<string, any> }) {
  const { rooms, devices, offline, loading } = useHomeData();
  const [previewWidth, setPreviewWidth] = useState(0);
  const drawable = rooms.filter((room) => Array.isArray(room.geometry) && room.geometry.length >= 3 && room.geometry.every((point: any) => Number.isFinite(point.x) && Number.isFinite(point.y)));
  const placed = devices.filter((device) => Number.isFinite(device.mapPosition?.x) && Number.isFinite(device.mapPosition?.y));
  const points = [...drawable.flatMap((room) => room.geometry), ...placed.map((device) => device.mapPosition)];
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const width = Math.max(1, Math.max(...xs) - minX);
  const height = Math.max(1, Math.max(...ys) - minY);
  const padding = Math.max(width, height) * 0.08;
  const markerSize = Math.max(width, height) * 0.012;
  const viewWidth = width + padding * 2;
  const viewHeight = height + padding * 2;
  const scale = Math.min(previewWidth / viewWidth, PREVIEW_HEIGHT / viewHeight);
  const offsetX = (previewWidth - viewWidth * scale) / 2;
  const offsetY = (PREVIEW_HEIGHT - viewHeight * scale) / 2;
  return (
    <View style={styles.gap}>
      <View style={styles.header}>
        <View style={styles.heading}><Icon name="map-outline" size={18} color={colors.primaryLight} /><Text accessibilityRole="header" style={styles.title}>{settings.title || 'Home map'}</Text></View>
        <Text style={styles.muted}>{offline ? 'Last known' : `${rooms.length} ${rooms.length === 1 ? 'room' : 'rooms'} · ${placed.length} placed`}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Open home map" accessibilityHint={settings.show_rooms !== false && drawable.length ? drawable.map((room) => `${room.name}${Number.isFinite(room.temperature?.value) ? `, ${room.temperature.value.toFixed(1)} degrees` : ''}`).join('; ') : undefined} onPress={() => router.navigate('/map')} onLayout={(event) => setPreviewWidth(event.nativeEvent.layout.width)} style={styles.preview}>
        {points.length ? (
          <Svg testID="home-map-preview-graphic" {...(Platform.OS === 'web' ? { 'aria-hidden': true } : { accessibilityElementsHidden: true, importantForAccessibility: 'no' as const })} width="100%" height="100%" viewBox={`${minX - padding} ${minY - padding} ${viewWidth} ${viewHeight}`} preserveAspectRatio="xMidYMid meet">
            {settings.show_rooms !== false ? drawable.map((room) => <Polygon key={room.id} points={room.geometry.map((point: any) => `${point.x},${point.y}`).join(' ')} fill="#39564d" stroke="#9bc5aa" strokeWidth={markerSize / 2} strokeLinejoin="round" />) : null}
            {settings.show_devices !== false ? placed.map((device) => <Circle key={device.key} cx={device.mapPosition.x} cy={device.mapPosition.y} r={markerSize} fill={device.availability === 'unavailable' ? colors.muted : colors.primaryLight} stroke={colors.surfaceDeep} strokeWidth={markerSize / 3} />) : null}
          </Svg>
        ) : <Text style={styles.muted}>{loading ? 'Loading map…' : 'No map has been drawn yet.'}</Text>}
        {settings.show_rooms !== false && previewWidth > 0 ? drawable.map((room) => {
          const roomXs = room.geometry.map((point: any) => point.x);
          const roomYs = room.geometry.map((point: any) => point.y);
          const left = Math.min(...roomXs);
          const top = Math.min(...roomYs);
          const roomWidth = (Math.max(...roomXs) - left) * scale;
          const roomHeight = (Math.max(...roomYs) - top) * scale;
          if (roomWidth < 36 || roomHeight < 22) return null;
          const roomLeft = offsetX + (left - minX + padding) * scale;
          const roomTop = offsetY + (top - minY + padding) * scale;
          const hasTemperature = Number.isFinite(room.temperature?.value);
          const stacked = hasTemperature && roomHeight >= 40;
          const name = String(room.name || 'Room');
          const temperature = hasTemperature ? `${room.temperature.value.toFixed(1)}°` : '';
          const labelWidth = Math.min(roomWidth, Math.max(hasTemperature ? 48 : 36, name.length * 7.5 + (hasTemperature && !stacked ? temperature.length * 7 + 20 : 18)));
          const labelHeight = stacked ? 36 : 22;
          const xPositions = [roomLeft + (roomWidth - labelWidth) / 2, roomLeft, roomLeft + roomWidth - labelWidth];
          const yPositions = [roomTop + (roomHeight - labelHeight) / 2, roomTop, roomTop + roomHeight - labelHeight];
          const candidates = [
            [xPositions[0], yPositions[0]], [xPositions[0], yPositions[1]], [xPositions[0], yPositions[2]],
            [xPositions[1], yPositions[0]], [xPositions[2], yPositions[0]],
            [xPositions[1], yPositions[1]], [xPositions[2], yPositions[1]],
            [xPositions[1], yPositions[2]], [xPositions[2], yPositions[2]],
          ];
          const markerPadding = Math.max(4, markerSize * scale + 2);
          const [labelLeft, labelTop] = candidates.find(([x, y]) => settings.show_devices === false || !placed.some((device) => {
            const markerX = offsetX + (device.mapPosition.x - minX + padding) * scale;
            const markerY = offsetY + (device.mapPosition.y - minY + padding) * scale;
            return markerX >= x - markerPadding && markerX <= x + labelWidth + markerPadding && markerY >= y - markerPadding && markerY <= y + labelHeight + markerPadding;
          })) || candidates[0];
          return (
            <View key={room.id} pointerEvents="none" style={[styles.roomLabel, hasTemperature && !stacked && styles.roomLabelInline, { left: labelLeft, top: labelTop, width: labelWidth, height: labelHeight }]}>
              <Text numberOfLines={1} style={styles.roomName}>{name}</Text>
              {hasTemperature ? <Text numberOfLines={1} style={styles.roomTemperature}>{temperature}</Text> : null}
            </View>
          );
        }) : null}
      </Pressable>
      <View style={styles.legend}>{settings.show_devices !== false ? <><View style={styles.dot} /><Text style={styles.muted}>Placed devices</Text></> : null}<Text style={styles.open}>Open map ›</Text></View>
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing.md },
  header: { minHeight: 44, paddingRight: 52, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  heading: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexShrink: 1 },
  title: { color: colors.text, fontSize: 15, fontWeight: '800', flexShrink: 1 },
  muted: { color: colors.muted, fontSize: 12 },
  preview: { height: PREVIEW_HEIGHT, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.borderSoft, backgroundColor: '#24313a', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  roomLabel: { position: 'absolute', justifyContent: 'center', alignItems: 'center', overflow: 'hidden', paddingHorizontal: 3, borderRadius: 5, backgroundColor: '#243b35' },
  roomLabelInline: { flexDirection: 'row', gap: 2 },
  roomName: { color: colors.text, fontSize: 11, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  roomTemperature: { color: colors.primaryLight, fontSize: 10, fontWeight: '600', textAlign: 'center' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primaryLight },
  open: { color: colors.primaryLight, marginLeft: 'auto', fontSize: 13, fontWeight: '700' },
});

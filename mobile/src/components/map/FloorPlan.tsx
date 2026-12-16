import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Polygon } from 'react-native-svg';

import { deviceIcon } from '@/components/devices/DeviceComponents';
import { clusterMapDevices } from '@/components/map/clusterMapDevices';
import { clampMapOffset, focusMapRoom, mapFrame, pinchMapOffset } from '@/components/map/mapViewport';
import { Icon } from '@/components/ui/primitives';
import { pointInPolygon } from '@/shared/core';
import { colors, radii, spacing, touchTarget } from '@/theme/tokens';

type Point = { x: number; y: number };
type MapDevice = {
  key: string;
  name: string;
  roomId: string;
  mapPosition: Point | null;
  availability: string;
  favoriteFields: { key: string; label: string; displayValue: string; unit: string }[];
};
type MapRoom = {
  id: string;
  name: string;
  geometry: Point[];
  devices: MapDevice[];
  lightsOn: number | null;
  temperature: { value: number } | null;
};

const DEVICE_ZOOM = 2;
const MAX_ZOOM = 6;
const LOCATION_ICON_SIZE = 26;
const ICON_CLEARANCE = LOCATION_ICON_SIZE / 2 + 2;
const ROOM_LABEL_SIZE = 44;

function roomBounds(rooms: MapRoom[], devices: MapDevice[]) {
  const points = rooms.flatMap((room) => room.geometry);
  if (!points.length) return null;
  const allPoints = [...points, ...devices.flatMap((device) => device.mapPosition ? [device.mapPosition] : [])];
  const xs = allPoints.map((point) => point.x);
  const ys = allPoints.map((point) => point.y);
  const pad = 12;
  return { minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, width: Math.max(...xs) - Math.min(...xs) + pad * 2, height: Math.max(...ys) - Math.min(...ys) + pad * 2 };
}

export function roomSummary(room: MapRoom) {
  const parts = [`${room.devices.length} ${room.devices.length === 1 ? 'device' : 'devices'}`];
  if (room.lightsOn) parts.push(`${room.lightsOn} ${room.lightsOn === 1 ? 'light' : 'lights'} on`);
  return parts.join(' · ');
}

function roomLabelPlacement(room: MapRoom, devices: MapDevice[], scale: number) {
  const xs = room.geometry.map((point) => point.x);
  const ys = room.geometry.map((point) => point.y);
  const left = Math.min(...xs) * scale, top = Math.min(...ys) * scale;
  const width = (Math.max(...xs) - Math.min(...xs)) * scale, height = (Math.max(...ys) - Math.min(...ys)) * scale;
  if (width < ROOM_LABEL_SIZE || height < ROOM_LABEL_SIZE) return undefined;
  const labelWidth = Math.min(width, Math.max(ROOM_LABEL_SIZE, room.name.length * 8 + 8));
  const maxX = width - labelWidth, maxY = height - ROOM_LABEL_SIZE;
  const x = [maxX / 2, 0, maxX];
  const y = [maxY / 2, 0, maxY];
  const candidates = [[x[0], y[0]], [x[0], y[1]], [x[0], y[2]], [x[1], y[0]], [x[2], y[0]], [x[1], y[1]], [x[2], y[1]], [x[1], y[2]], [x[2], y[2]]];
  const markers = devices.flatMap((device) => {
    if (!device.mapPosition) return [];
    const markerX = device.mapPosition.x * scale - left, markerY = device.mapPosition.y * scale - top;
    return markerX >= -ICON_CLEARANCE && markerX <= width + ICON_CLEARANCE && markerY >= -ICON_CLEARANCE && markerY <= height + ICON_CLEARANCE ? [{ x: markerX, y: markerY }] : [];
  });
  if (!markers.length) return undefined;
  const inside = candidates.filter(([candidateX, candidateY]) => pointInPolygon({ x: (left + candidateX + labelWidth / 2) / scale, y: (top + candidateY + ROOM_LABEL_SIZE / 2) / scale }, room.geometry));
  const textWidth = Math.min(labelWidth, Math.max(36, room.name.length * 7));
  const textHeight = room.temperature ? 36 : 18;
  const overlap = ([candidateX, candidateY]: number[]) => markers.reduce((total, marker) => {
    const markerX = marker.x, markerY = marker.y;
    const textLeft = candidateX + (labelWidth - textWidth) / 2, textTop = candidateY + (ROOM_LABEL_SIZE - textHeight) / 2;
    const overlapX = Math.max(0, Math.min(textLeft + textWidth, markerX + ICON_CLEARANCE) - Math.max(textLeft, markerX - ICON_CLEARANCE));
    const overlapY = Math.max(0, Math.min(textTop + textHeight, markerY + ICON_CLEARANCE) - Math.max(textTop, markerY - ICON_CLEARANCE));
    return total + overlapX * overlapY;
  }, 0);
  const positions = inside.length ? inside : candidates;
  const best = positions.reduce((chosen, candidate) => {
    const score = overlap(candidate);
    return score < chosen.score ? { point: candidate, score } : chosen;
  }, { point: positions[0], score: overlap(positions[0]) }).point;
  return { left: `${best[0] / width * 100}%` as const, top: `${best[1] / height * 100}%` as const, width: labelWidth };
}

function RoomLabel({ room, bounds, compact, selected, onSelect, devices = [], iconScale = 0 }: { room: MapRoom; bounds: NonNullable<ReturnType<typeof roomBounds>>; compact: boolean; selected: boolean; onSelect?: (id: string) => void; devices?: MapDevice[]; iconScale?: number }) {
  const xs = room.geometry.map((point) => point.x);
  const ys = room.geometry.map((point) => point.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const placement = iconScale > 0 && devices.length ? roomLabelPlacement(room, devices, iconScale) : undefined;
  const label = <><Text numberOfLines={1} style={[styles.mapName, compact && styles.mapNameCompact]}>{room.name}</Text>{room.temperature ? <Text numberOfLines={1} style={styles.mapTemperature}>{room.temperature.value.toFixed(1)}°</Text> : null}</>;
  return (
    <View pointerEvents={onSelect ? 'box-none' : 'none'} style={[styles.mapLabel, {
      left: `${((left - bounds.minX) / bounds.width) * 100}%`,
      top: `${((top - bounds.minY) / bounds.height) * 100}%`,
      width: `${((Math.max(...xs) - left) / bounds.width) * 100}%`,
      height: `${((Math.max(...ys) - top) / bounds.height) * 100}%`,
    }]}>
      {onSelect ? <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} aria-checked={selected} accessibilityLabel={`${room.name}, ${roomSummary(room)}`} onPress={() => onSelect(room.id)} style={[styles.roomLabel, placement && styles.positionedRoomLabel, placement]}>{label}</Pressable> : label}
    </View>
  );
}

function MapShapes({ rooms, bounds, selectedRoomId, onSelect, compact, devices, iconScale }: { rooms: MapRoom[]; bounds: NonNullable<ReturnType<typeof roomBounds>>; selectedRoomId?: string; onSelect?: (id: string) => void; compact: boolean; devices?: MapDevice[]; iconScale?: number }) {
  return (
    <>
      <Svg width="100%" height="100%" viewBox={`${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}`}>
        {rooms.map((room) => {
          const selected = room.id === selectedRoomId;
          const shape = { points: room.geometry.map((point) => `${point.x},${point.y}`).join(' '), fill: selected ? '#395d50' : '#35444e', stroke: selected ? '#a7ddba' : '#60737a', strokeWidth: selected ? 3 : 1.5, strokeLinejoin: 'round' as const };
          return Platform.OS === 'web'
            ? <polygon key={room.id} {...shape} aria-hidden="true" onClick={onSelect ? () => onSelect(room.id) : undefined} />
            : <Polygon key={room.id} {...shape} accessible={false} onPress={onSelect ? () => onSelect(room.id) : undefined} />;
        })}
      </Svg>
      {rooms.map((room) => <RoomLabel key={room.id} room={room} bounds={bounds} compact={compact} selected={room.id === selectedRoomId} onSelect={onSelect} devices={devices} iconScale={iconScale} />)}
    </>
  );
}

function DeviceMarker({ device, left, top, onSelect }: { device: MapDevice; left: number; top: number; onSelect?: (device: MapDevice) => void }) {
  const unavailable = device.availability === 'unavailable';
  const fields = device.favoriteFields.slice(0, 2);
  return (
    <View style={[styles.markerAnchor, { left: `${left}%`, top: `${top}%` }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${device.name} controls`} accessibilityHint={unavailable ? 'Device is unavailable.' : undefined} disabled={!onSelect} onPress={() => onSelect?.(device)} style={({ pressed }) => [styles.marker, pressed && styles.markerPressed]}>
        <View style={styles.markerTitle}>
          <View style={[styles.markerIcon, unavailable && styles.markerIconUnavailable]}><Icon name={deviceIcon(device)} size={13} color={unavailable ? colors.muted : colors.primaryLight} /></View>
          <Text numberOfLines={1} style={styles.markerName}>{device.name}</Text>
        </View>
        {fields.length ? <View style={styles.markerFields}>
          {fields.map((field) => (
            <View key={field.key} style={styles.markerFieldRow}>
              <Text numberOfLines={1} style={styles.markerFieldLabel}>{field.label}</Text>
              <Text numberOfLines={1} style={styles.markerFieldValue}>{unavailable ? '—' : `${field.displayValue}${field.unit ? ` ${field.unit}` : ''}`}</Text>
            </View>
          ))}
        </View> : null}
      </Pressable>
    </View>
  );
}

function DeviceLocationIcon({ device, left, top, onSelect }: { device: MapDevice; left: number; top: number; onSelect?: (device: MapDevice) => void }) {
  const unavailable = device.availability === 'unavailable';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${device.name} controls`} accessibilityHint={unavailable ? 'Device is unavailable. Opens device details.' : 'Opens device controls.'} disabled={!onSelect} onPress={() => onSelect?.(device)} style={({ pressed }) => [styles.locationTarget, { left: `${left}%`, top: `${top}%` }, pressed && styles.markerPressed]}>
      <View pointerEvents="none" style={[styles.locationIcon, unavailable && styles.locationIconUnavailable]}>
        <Icon name={deviceIcon(device)} size={14} color={unavailable ? colors.muted : colors.primaryLight} />
      </View>
    </Pressable>
  );
}

function InteractivePlan({ rooms, devices, bounds, selectedRoomId, onSelect, onSelectDevice, onEdit, editDisabled }: { rooms: MapRoom[]; devices: MapDevice[]; bounds: NonNullable<ReturnType<typeof roomBounds>>; selectedRoomId?: string; onSelect?: (id: string) => void; onSelectDevice?: (device: MapDevice) => void; onEdit?: () => void; editDisabled?: boolean }) {
  const { height: screenHeight } = useWindowDimensions();
  const height = Math.max(190, Math.min(320, screenHeight * 0.38));
  const [width, setWidth] = useState(0);
  const [showDevices, setShowDevices] = useState(false);
  const [clusterZoom, setClusterZoom] = useState(1);
  const [selectedClusterKeys, setSelectedClusterKeys] = useState<string[] | null>(null);
  const zoom = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startZoom = useSharedValue(1);
  const focalX = useSharedValue(0);
  const focalY = useSharedValue(0);
  const didMove = useSharedValue(false);
  const gestureSession = useSharedValue(0);
  const fit = width ? Math.min(width / bounds.width, height / bounds.height) : 0;
  const mapWidth = bounds.width * fit;
  const mapHeight = bounds.height * fit;
  const geometry = { width, height, mapWidth, mapHeight };
  const clusters = useMemo(() => clusterMapDevices(devices, fit * clusterZoom, showDevices), [clusterZoom, devices, fit, showDevices]);
  const selectedCluster = selectedClusterKeys ? devices.filter((device) => selectedClusterKeys.includes(device.key)) : null;
  const canPan = useDerivedValue(() => zoom.value > 1.01);

  useEffect(() => {
    const offset = clampMapOffset({ width, height, mapWidth, mapHeight }, zoom.get(), x.get(), y.get());
    x.set(offset.x);
    y.set(offset.y);
  }, [width, height, mapWidth, mapHeight, x, y, zoom]);

  useAnimatedReaction(() => zoom.value >= DEVICE_ZOOM, (next, previous) => {
    if (next !== previous) scheduleOnRN(setShowDevices, next);
  });
  useAnimatedReaction(() => Math.floor(zoom.value * 4) / 4, (next, previous) => {
    if (next !== previous) scheduleOnRN(setClusterZoom, next);
  });

  const clearGesture = (session: number) => {
    setTimeout(() => {
      if (gestureSession.get() === session) didMove.set(false);
    }, 120);
  };
  const pan = usePanGesture({
    testID: 'map-pan',
    enabled: canPan,
    minDistance: 6,
    maxPointers: 1,
    onBegin: () => { gestureSession.set(gestureSession.value + 1); didMove.set(false); },
    onActivate: () => { didMove.set(true); startX.set(x.value); startY.set(y.value); },
    onUpdate: (event) => {
      const offset = clampMapOffset(geometry, zoom.value, startX.value + event.translationX, startY.value + event.translationY);
      x.set(offset.x);
      y.set(offset.y);
    },
    onFinalize: () => { if (didMove.value) scheduleOnRN(clearGesture, gestureSession.value); },
  });
  const pinch = usePinchGesture({
    testID: 'map-pinch',
    onBegin: () => { gestureSession.set(gestureSession.value + 1); didMove.set(false); },
    onActivate: (event) => {
      didMove.set(true);
      startZoom.set(zoom.value);
      startX.set(x.value);
      startY.set(y.value);
      focalX.set(event.focalX - width / 2);
      focalY.set(event.focalY - height / 2);
    },
    onUpdate: (event) => {
      const next = Math.max(1, Math.min(MAX_ZOOM, startZoom.value * event.scale));
      const offset = pinchMapOffset(geometry, next, startZoom.value, { x: startX.value, y: startY.value }, { x: focalX.value, y: focalY.value }, { x: event.focalX - width / 2, y: event.focalY - height / 2 });
      x.set(offset.x);
      y.set(offset.y);
      zoom.set(next);
    },
    onFinalize: () => { if (didMove.value) scheduleOnRN(clearGesture, gestureSession.value); },
  });
  const gesture = useSimultaneousGestures(pan, pinch);
  const diagramStyle = useAnimatedStyle(() => mapFrame(geometry, zoom.value, { x: x.value, y: y.value }));

  const changeZoom = (direction: number) => {
    const next = direction === 0 ? 1 : Math.max(1, Math.min(MAX_ZOOM, zoom.get() * (direction > 0 ? 1.5 : 1 / 1.5)));
    const offset = clampMapOffset(geometry, next, x.get(), y.get());
    x.set(withTiming(offset.x, { duration: 180 }));
    y.set(withTiming(offset.y, { duration: 180 }));
    zoom.set(withTiming(next, { duration: 180 }));
  };
  const selectDevice = onSelectDevice ? (device: MapDevice) => { if (!didMove.get()) onSelectDevice(device); } : undefined;
  const focusRoom = () => {
    const room = rooms.find((item) => item.id === selectedRoomId);
    if (!room || !width) return;
    const target = focusMapRoom(geometry, bounds, room.geometry, MAX_ZOOM);
    x.set(withTiming(target.x, { duration: 180 }));
    y.set(withTiming(target.y, { duration: 180 }));
    zoom.set(withTiming(target.zoom, { duration: 180 }));
  };

  return (
    <View style={styles.wrap}>
      <GestureDetector gesture={gesture}>
        <View testID="map-viewport" style={[styles.canvas, { height }]} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
          {width > 0 ? (
            <Animated.View testID="map-diagram" style={[styles.diagram, diagramStyle]}>
              <MapShapes rooms={rooms} bounds={bounds} selectedRoomId={selectedRoomId} onSelect={(id) => { if (!didMove.get()) onSelect?.(id); }} compact={false} devices={devices} iconScale={showDevices ? 0 : fit} />
              {clusters.map((cluster) => {
                const left = ((cluster.x - bounds.minX) / bounds.width) * 100;
                const top = ((cluster.y - bounds.minY) / bounds.height) * 100;
                if (cluster.devices.length > 1) return <Pressable key={cluster.key} accessibilityRole="button" accessibilityLabel={`Show ${cluster.devices.length} nearby devices: ${cluster.devices.slice(0, 2).map((device) => device.name).join(', ')}`} accessibilityHint="Opens a list of devices at this location." onPress={() => { if (!didMove.get()) setSelectedClusterKeys(cluster.devices.map((device) => device.key)); }} style={[styles.locationTarget, { left: `${left}%`, top: `${top}%` }]}><View style={styles.clusterIcon}><Text style={styles.clusterText}>{cluster.devices.length}</Text></View></Pressable>;
                const device = cluster.devices[0];
                return showDevices ? <DeviceMarker key={cluster.key} device={device} left={left} top={top} onSelect={selectDevice} /> : <DeviceLocationIcon key={cluster.key} device={device} left={left} top={top} onSelect={selectDevice} />;
              })}
            </Animated.View>
          ) : null}
        </View>
      </GestureDetector>
      <View style={styles.toolbar}>
        <Text style={styles.hint}>{showDevices ? 'Drag to move · tap a device' : 'Tap a device · pinch to zoom'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" onPress={() => changeZoom(-1)} style={styles.zoomButton}><Icon name="remove" size={18} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Reset map zoom" onPress={() => changeZoom(0)} style={styles.zoomButton}><Icon name="scan-outline" size={18} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" onPress={() => changeZoom(1)} style={styles.zoomButton}><Icon name="add" size={18} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Focus selected room" accessibilityState={{ disabled: !selectedRoomId }} disabled={!selectedRoomId} onPress={focusRoom} style={[styles.zoomButton, !selectedRoomId && styles.disabled]}><Icon name="locate-outline" size={18} /></Pressable>
        {onEdit ? <Pressable accessibilityRole="button" accessibilityLabel="Edit map" accessibilityState={{ disabled: editDisabled }} disabled={editDisabled} onPress={onEdit} style={[styles.zoomButton, editDisabled && { opacity: 0.4 }]}><Icon name="create-outline" size={19} color={colors.primaryLight} /></Pressable> : null}
      </View>
      {selectedCluster ? <View style={styles.clusterPanel}><View style={styles.clusterHeader}><Text style={styles.roomName}>Nearby devices</Text><Pressable accessibilityRole="button" accessibilityLabel="Close nearby devices" onPress={() => setSelectedClusterKeys(null)} style={styles.clusterClose}><Icon name="close" size={22} /></Pressable></View>{selectedCluster.map((device) => <Pressable key={device.key} accessibilityRole="button" accessibilityLabel={`Open ${device.name} controls from nearby devices`} onPress={() => { setSelectedClusterKeys(null); selectDevice?.(device); }} style={styles.clusterRow}><Icon name={deviceIcon(device)} size={19} color={colors.primaryLight} /><View style={styles.clusterDevice}><Text numberOfLines={1} style={styles.clusterName}>{device.name}</Text>{device.favoriteFields.slice(0, 2).map((field) => <Text key={field.key} numberOfLines={1} style={styles.clusterField}>{field.label}: {device.availability === 'unavailable' ? '—' : `${field.displayValue}${field.unit ? ` ${field.unit}` : ''}`}</Text>)}</View><Icon name="chevron-forward" size={18} color={colors.muted} /></Pressable>)}</View> : null}
    </View>
  );
}

export function FloorPlan({ rooms, devices = [], selectedRoomId, onSelect, onSelectDevice, onEdit, editDisabled, compact = false }: { rooms: MapRoom[]; devices?: MapDevice[]; selectedRoomId?: string; onSelect?: (roomId: string) => void; onSelectDevice?: (device: MapDevice) => void; onEdit?: () => void; editDisabled?: boolean; compact?: boolean }) {
  const drawable = rooms.filter((room) => room.geometry?.length >= 3);
  const unplaced = rooms.filter((room) => room.geometry?.length < 3);
  const positionedDevices = devices.filter((device) => device.mapPosition && Number.isFinite(device.mapPosition.x) && Number.isFinite(device.mapPosition.y));
  const bounds = roomBounds(drawable, compact ? [] : positionedDevices);
  return (
    <View style={styles.wrap}>
      {bounds ? compact ? (
        <View style={[styles.canvas, { aspectRatio: bounds.width / bounds.height }]}>
          <MapShapes rooms={drawable} bounds={bounds} compact />
        </View>
      ) : <InteractivePlan rooms={drawable} devices={positionedDevices} bounds={bounds} selectedRoomId={selectedRoomId} onSelect={onSelect} onSelectDevice={onSelectDevice} onEdit={onEdit} editDisabled={editDisabled} /> : null}
      {!compact && unplaced.length ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="Rooms not on map" style={styles.rooms}>
          {unplaced.map((room) => (
            <Pressable key={room.id} accessibilityRole="radio" accessibilityState={{ checked: room.id === selectedRoomId }} aria-checked={room.id === selectedRoomId} accessibilityLabel={`${room.name}, ${roomSummary(room)}`} onPress={() => onSelect?.(room.id)} style={[styles.room, room.id === selectedRoomId && styles.roomSelected]}>
              <Text numberOfLines={1} style={styles.roomName}>{room.name}</Text>
              <Text style={styles.roomMeta}>{roomSummary(room)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  canvas: { width: '100%', borderRadius: radii.xl, borderWidth: 1, borderColor: colors.borderSoft, backgroundColor: '#24313a', overflow: 'hidden' },
  diagram: { position: 'absolute' },
  mapLabel: { position: 'absolute', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, overflow: 'hidden' },
  roomLabel: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  positionedRoomLabel: { position: 'absolute', height: ROOM_LABEL_SIZE },
  mapName: { color: colors.text, fontSize: 13, fontWeight: '700', letterSpacing: -0.2, textAlign: 'center' },
  mapNameCompact: { fontSize: 12, fontWeight: '600' },
  mapTemperature: { color: colors.primaryLight, fontSize: 12, fontWeight: '600', marginTop: 3, textAlign: 'center' },
  locationTarget: { position: 'absolute', width: touchTarget, height: touchTarget, marginLeft: -touchTarget / 2, marginTop: -touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  locationIcon: { width: LOCATION_ICON_SIZE, height: LOCATION_ICON_SIZE, alignItems: 'center', justifyContent: 'center', borderRadius: LOCATION_ICON_SIZE / 2, borderWidth: 1, borderColor: colors.primaryLight, backgroundColor: colors.surfaceDeep },
  locationIconUnavailable: { borderColor: colors.muted },
  clusterIcon: { minWidth: 30, height: 30, borderRadius: 15, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySurface, borderWidth: 1, borderColor: colors.primaryLight },
  clusterText: { color: colors.text, fontSize: 13, fontWeight: '800' },
  clusterPanel: { padding: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderSoft, backgroundColor: colors.surface },
  clusterHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: spacing.sm },
  clusterRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.borderSoft },
  clusterClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  clusterDevice: { flex: 1, minWidth: 0 },
  clusterName: { color: colors.text, fontWeight: '600' },
  clusterField: { color: colors.muted, fontSize: 12, marginTop: 2 },
  disabled: { opacity: 0.4 },
  markerAnchor: { position: 'absolute', width: 160, marginLeft: -80, marginTop: -26 },
  marker: { padding: 7, borderRadius: radii.lg, borderWidth: 1, borderColor: 'rgba(190, 232, 209, 0.32)', backgroundColor: 'rgba(38, 53, 60, 0.97)' },
  markerPressed: { opacity: 0.75 },
  markerTitle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  markerIcon: { width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(85, 154, 119, 0.24)' },
  markerIconUnavailable: { backgroundColor: 'rgba(150, 164, 170, 0.15)' },
  markerName: { flex: 1, color: colors.text, fontSize: 12, fontWeight: '700' },
  markerFields: { marginTop: 4, paddingTop: 4, gap: 2, borderTopWidth: 1, borderTopColor: 'rgba(190, 220, 207, 0.14)' },
  markerFieldRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  markerFieldLabel: { flex: 1, color: colors.muted, fontSize: 11, lineHeight: 14 },
  markerFieldValue: { maxWidth: '60%', color: colors.text, fontSize: 11, lineHeight: 14, fontWeight: '700', textAlign: 'right' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  hint: { flex: 1, color: colors.muted, fontSize: 12 },
  zoomButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radii.md, backgroundColor: colors.surface },
  rooms: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  room: { flexGrow: 1, flexBasis: '45%', minHeight: 65, padding: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderSoft, backgroundColor: colors.surface, justifyContent: 'center' },
  roomSelected: { borderColor: 'rgba(182, 247, 193, 0.55)', backgroundColor: colors.primarySurface },
  roomName: { color: colors.text, fontSize: 15, fontWeight: '700' },
  roomMeta: { color: colors.muted, fontSize: 12, marginTop: 5 },
});

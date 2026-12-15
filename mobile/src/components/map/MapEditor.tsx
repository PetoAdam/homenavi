import { ComponentRef, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Polygon, Polyline, Text as SvgText } from 'react-native-svg';

import { Button, Chip, Icon, SegmentedControl } from '@/components/ui/primitives';
import { HomenaviClient } from '@/lib/clientTypes';
import { colors, radii, spacing } from '@/theme/tokens';
import { confirmWorkflow } from '@/components/automations/workflowConfirm';
import { collectSnapTargets, snapAxisToVertices, snapForDraw, snapPoint, snapToGrid } from '@/shared/core';

type Point = { x: number; y: number };
type Room = { id: string; name: string; geometry: Point[]; raw: { meta?: { map?: unknown } } };
type Device = { key: string; ersId: string; name: string; roomId: string; mapPosition: Point | null; raw: { meta?: { map?: unknown } } };
type Mode = 'shape' | 'draw' | 'device';

export function pointInRoom(point: Point, polygon: Point[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stable(item)]));
  return value;
}

function same(a: unknown, b: unknown) {
  return JSON.stringify(stable(a ?? null)) === JSON.stringify(stable(b ?? null));
}

export function validRoomShape(points: Point[]) {
  if (points.length < 3 || points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return false;
  const orient = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const onSegment = (a: Point, b: Point, p: Point) => orient(a, b, p) === 0 && p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (a.x === b.x && a.y === b.y) return false;
    for (let j = i + 1; j < points.length; j++) {
      if (j === i + 1 || (i === 0 && j === points.length - 1)) continue;
      const c = points[j], d = points[(j + 1) % points.length];
      const abC = orient(a, b, c), abD = orient(a, b, d), cdA = orient(c, d, a), cdB = orient(c, d, b);
      if ((abC * abD < 0 && cdA * cdB < 0) || onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b)) return false;
    }
  }
  const area = points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0);
  return Math.abs(area) > 1;
}

function boundsFor(rooms: Room[], width: number, height: number) {
  const points = rooms.flatMap((room) => room.geometry);
  const xs = points.map((point) => point.x), ys = points.map((point) => point.y);
  const left = points.length ? Math.min(...xs) : 0;
  const top = points.length ? Math.min(...ys) : 0;
  const worldWidth = points.length ? Math.max(...xs) - left : 600;
  const worldHeight = points.length ? Math.max(...ys) - top : 400;
  const scale = Math.max((worldWidth + 160) / width, (worldHeight + 160) / height, 1);
  return { x: left + worldWidth / 2 - width * scale / 2, y: top + worldHeight / 2 - height * scale / 2, scale };
}

export function MapEditor({ visible, rooms, devices, client, offline, onClose, onSaved }: { visible: boolean; rooms: Room[]; devices: Device[]; client: HomenaviClient; offline: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  return visible ? <Editor rooms={rooms} devices={devices} client={client} offline={offline} onClose={onClose} onSaved={onSaved} /> : null;
}

function Editor({ rooms, devices, client, offline, onClose, onSaved }: { rooms: Room[]; devices: Device[]; client: HomenaviClient; offline: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const { height: screenHeight } = useWindowDimensions();
  const canvasHeight = Math.max(220, Math.min(380, screenHeight * 0.42));
  const [canvasWidth, setCanvasWidth] = useState(0);
  const canvasRef = useRef<ComponentRef<typeof Pressable>>(null);
  const [focusRoom, setFocusRoom] = useState(false);
  const [mode, setMode] = useState<Mode>('shape');
  const [roomId, setRoomId] = useState(rooms[0]?.id || '');
  const room = rooms.find((item) => item.id === roomId);
  const [name, setName] = useState(room?.name || '');
  const [points, setPoints] = useState<Point[]>(room?.geometry || []);
  const [drawTouched, setDrawTouched] = useState(false);
  const [baseRoom, setBaseRoom] = useState(room);
  const [vertex, setVertex] = useState<number | null>(null);
  const [deviceKey, setDeviceKey] = useState('');
  const device = devices.find((item) => item.key === deviceKey);
  const [baseDevice, setBaseDevice] = useState<Device | undefined>();
  const [placement, setPlacement] = useState<{ point: Point; roomId: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [snap, setSnap] = useState({ vertex: true, edge: true, align: true, ortho: true, grid: false });
  const [snapNotice, setSnapNotice] = useState('');
  const frame = useMemo(() => boundsFor(focusRoom && room?.geometry.length ? [room] : rooms, Math.max(canvasWidth, 1), canvasHeight), [rooms, room, focusRoom, canvasWidth, canvasHeight]);
  const dirty = mode === 'device' ? !!placement : name !== (baseRoom?.name || '') || (mode !== 'draw' || drawTouched) && !same(points, baseRoom?.geometry || []);

  const confirmDiscard = (action: () => void) => {
    if (!dirty) { action(); return; }
    confirmWorkflow({ title: 'Discard map changes?', message: 'Your unsaved changes will be lost.', confirmLabel: 'Discard', cancelLabel: 'Keep editing', onConfirm: action });
  };
  const selectRoom = (item?: Room, drawing = mode === 'draw') => {
    setRoomId(item?.id || '');
    setBaseRoom(item);
    setName(item?.name || '');
    setPoints(drawing ? [] : item?.geometry || []);
    setDrawTouched(false);
    setVertex(null);
    setPlacement(null);
    setError('');
  };
  const changeMode = (next: Mode) => confirmDiscard(() => {
    setMode(next);
    selectRoom(rooms.find((item) => item.id === roomId), next === 'draw');
    setDeviceKey('');
    setBaseDevice(undefined);
  });
  const tapCanvas = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) { setError('Could not locate that tap. Please try again.'); return; }
    let point = { x: frame.x + x * frame.scale, y: frame.y + y * frame.scale };
    setError('');
    const targets = collectSnapTargets(rooms.filter((item) => item.id !== roomId).map((item) => ({ points: item.geometry })), { points });
    const threshold = 10 * frame.scale;
    if (mode === 'draw') {
      const result = snapForDraw(points.at(-1), point, points[0], { ...targets, snapSettings: snap, snapWorld: threshold, gridSize: 28, orthoRatio: Math.tan(5 * Math.PI / 180) });
      if (result.point?.snapKind === 'close' && points.length >= 3) { setSnapNotice('Outline closed. Save to finish.'); return; }
      point = { x: result.point.x, y: result.point.y };
      setSnapNotice(result.point.snapped ? 'Snapped to guide' : '');
      setDrawTouched(true); setPoints((previous) => [...previous, point]);
    }
    else if (mode === 'shape' && vertex !== null) {
      if (snap.grid) point = snapToGrid(point, 28, threshold);
      if (snap.align) point = snapAxisToVertices(point, targets.vertices, threshold, points[vertex]);
      point = snapPoint(point, targets.vertices, targets.segments, threshold, { vertex: false, edge: snap.edge });
      point = { x: point.x, y: point.y };
      setPoints((previous) => previous.map((item, index) => index === vertex ? point : item));
      setVertex(null);
    } else if (mode === 'device' && device) {
      const target = rooms.find((item) => pointInRoom(point, item.geometry));
      if (!target) { setError('Tap inside a room to place the device.'); return; }
      setPlacement({ point, roomId: target.id });
    }
  };
  const save = async () => {
    setSaving(true);
    setError('');
    try {
      if (offline) throw new Error('Reconnect before saving map changes.');
      if (mode === 'device') {
        if (!device?.ersId || !baseDevice || !placement) throw new Error('Choose a device and tap inside a room.');
        const latest = await client.listErsDevices();
        if (!latest.success || !Array.isArray(latest.data)) throw new Error(latest.error || 'Could not check the current device.');
        const current = latest.data.find((item: { id: string }) => item.id === device.ersId);
        if (!current || (current.room_id || '') !== baseDevice.roomId || !same(current.meta?.map, baseDevice.raw.meta?.map)) throw new Error('This device changed elsewhere. Close the editor and try again.');
        const result = await client.patchErsDevice(device.ersId, { room_id: placement.roomId, meta: { map: placement.point } });
        if (!result.success) throw new Error(result.error || 'Device placement could not be saved.');
      } else {
        if (!name.trim()) throw new Error('Enter a room name.');
        if (!validRoomShape(points)) throw new Error('Draw at least three corners without crossing walls.');
        if (baseRoom) {
          const latest = await client.listErsRooms();
          if (!latest.success || !Array.isArray(latest.data)) throw new Error(latest.error || 'Could not check the current room.');
          const current = latest.data.find((item: { id: string }) => item.id === baseRoom.id);
          if (!current || current.name !== baseRoom.name || !same(current.meta?.map, baseRoom.raw.meta?.map)) throw new Error('This room changed elsewhere. Close the editor and try again.');
          const map = mode === 'draw' || points.length !== baseRoom.geometry.length ? { points, wall_lengths: [] } : { points };
          const result = await client.patchErsRoom(baseRoom.id, { ...(name.trim() !== baseRoom.name ? { name: name.trim() } : {}), meta: { map } });
          if (!result.success) throw new Error(result.error || 'Room could not be saved.');
        } else {
          const result = await client.createErsRoom({ name: name.trim(), meta: { map: { points, wall_lengths: [] } } });
          if (!result.success) throw new Error(result.error || 'Room could not be created.');
        }
      }
      await onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Map changes could not be saved.');
    } finally { setSaving(false); }
  };
  const drawPoints = (items: Point[]) => items.map((point) => `${point.x},${point.y}`).join(' ');
  const otherRooms = rooms.filter((item) => item.id !== roomId || mode === 'device');
  return (
    <Modal visible animationType="slide" supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']} onRequestClose={() => confirmDiscard(onClose)}>
      <SafeAreaView style={styles.root}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to map" disabled={saving} onPress={() => confirmDiscard(onClose)} style={styles.headerButton}><Icon name="chevron-back" color={colors.primaryLight} /></Pressable>
          <View style={styles.flex}><Text style={styles.title}>Edit map</Text><Text style={styles.subtle}>Your changes sync with HomeNavi</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Add device to map" disabled={saving} onPress={() => changeMode('device')} style={styles.headerButton}><Icon name="add-circle-outline" color={colors.primaryLight} size={24} /></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Save map changes" disabled={!dirty || saving || offline} onPress={() => void save()} style={styles.headerButton}><Text style={[styles.save, (!dirty || saving || offline) && styles.disabled]}>{saving ? '…' : 'Save'}</Text></Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {offline ? <Text accessibilityRole="alert" style={styles.error}>Map editing is unavailable offline. Your draft is retained until you reconnect.</Text> : null}
          <View pointerEvents={offline ? 'none' : 'auto'} accessibilityElementsHidden={offline} importantForAccessibility={offline ? 'no-hide-descendants' : 'auto'} style={[styles.editorContent, offline && styles.disabled]}>
          <SegmentedControl label="Map editing mode" value={mode} onChange={changeMode} options={[{ value: 'shape', label: 'Corners' }, { value: 'draw', label: 'Draw' }, { value: 'device', label: 'Devices' }]} />
          <Text style={styles.description}>{mode === 'device' ? 'Choose a device, then tap inside a room to place it.' : mode === 'draw' ? 'Tap to add corners in order. Save when the outline is complete.' : 'Select a room, tap a corner, then tap its new position.'}</Text>
          {mode !== 'device' ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{([{ key: 'vertex', label: 'Vertices' }, { key: 'edge', label: 'Edges' }, { key: 'align', label: 'Align' }, { key: 'ortho', label: 'Ortho' }, { key: 'grid', label: 'Grid' }] as const).map(({ key, label }) => <Chip key={key} label={label} selected={snap[key]} onPress={() => setSnap((previous) => ({ ...previous, [key]: !previous[key] }))} />)}</ScrollView> : null}
          {mode === 'draw' && snapNotice ? <Text style={styles.subtle}>{snapNotice}</Text> : null}
          {mode !== 'device' ? <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {rooms.map((item) => <Chip key={item.id} label={item.name} selected={roomId === item.id} onPress={() => confirmDiscard(() => selectRoom(item))} />)}
              {mode === 'draw' ? <Chip label="+ New room" selected={!roomId} onPress={() => confirmDiscard(() => selectRoom())} /> : null}
            </ScrollView>
            <TextInput accessibilityLabel="Room name" value={name} onChangeText={setName} placeholder="Room name" placeholderTextColor={colors.muted} style={styles.input} />
          </> : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {devices.filter((item) => item.ersId).map((item) => <Chip key={item.key} label={item.name} selected={deviceKey === item.key} onPress={() => confirmDiscard(() => { setDeviceKey(item.key); setBaseDevice(item); setPlacement(null); setError(''); })} />)}
          </ScrollView>}
          <Pressable ref={canvasRef} testID="map-editor-canvas" accessibilityLabel="Map editor canvas" accessibilityHint="Tap to place a corner or device" onLayout={(event) => setCanvasWidth(event.nativeEvent.layout.width)} onPress={(event) => {
            const { pageX, pageY, locationX, locationY } = event.nativeEvent;
            if (Number.isFinite(pageX) && Number.isFinite(pageY) && canvasRef.current) {
              canvasRef.current.measure((_x, _y, _width, _height, left, top) => tapCanvas(pageX - left, pageY - top));
            } else tapCanvas(locationX, locationY);
          }} style={[styles.canvas, { height: canvasHeight }]}>
            {canvasWidth > 0 ? <Svg width="100%" height="100%" viewBox={`${frame.x} ${frame.y} ${canvasWidth * frame.scale} ${canvasHeight * frame.scale}`}>
              {otherRooms.filter((item) => item.geometry.length >= 3).map((item) => <Polygon key={item.id} points={drawPoints(item.geometry)} fill="#35444e" stroke="#60737a" strokeWidth={2 * frame.scale} />)}
              {mode !== 'device' && points.length >= 3 ? <Polygon points={drawPoints(points)} fill="#395d50" stroke="#a7ddba" strokeWidth={2 * frame.scale} /> : null}
              {otherRooms.filter((item) => item.geometry.length >= 3).map((item) => {
                const xs = item.geometry.map((point) => point.x), ys = item.geometry.map((point) => point.y);
                return <SvgText key={`label-${item.id}`} pointerEvents="none" x={(Math.min(...xs) + Math.max(...xs)) / 2} y={(Math.min(...ys) + Math.max(...ys)) / 2} fill="#d2dfdf" fontFamily={Platform.OS === 'web' ? 'system-ui' : Platform.OS === 'android' ? 'sans-serif' : 'System'} fontWeight="600" fontSize={12 * frame.scale} textAnchor="middle">{item.name}</SvgText>;
              })}
              {mode === 'draw' && points.length > 1 ? <Polyline points={drawPoints(points)} fill="none" stroke="#bce8ca" strokeWidth={2 * frame.scale} /> : null}
              {mode !== 'device' ? points.map((point, index) => {
                const shape = { cx: point.x, cy: point.y, r: (index === vertex ? 9 : 7) * frame.scale, fill: index === vertex ? '#fff' : '#a7ddba', stroke: '#24313a', strokeWidth: 2 * frame.scale };
                return Platform.OS === 'web' ? (
                  <circle key={index} {...shape} {...(mode === 'shape' ? {
                    role: 'button', 'aria-label': `Corner ${index + 1}`, tabIndex: 0,
                    onClick: (event) => { event.stopPropagation(); setVertex(index); },
                    onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); setVertex(index); } },
                  } : { 'aria-hidden': true })} />
                ) : <Circle key={index} {...shape} accessibilityLabel={`Corner ${index + 1}`} accessible={mode === 'shape'} onPress={mode === 'shape' ? (event) => { event.stopPropagation(); setVertex(index); } : undefined} />;
              }) : null}
              {mode === 'device' && (placement?.point || device?.mapPosition) ? <Circle cx={(placement?.point || device?.mapPosition)?.x} cy={(placement?.point || device?.mapPosition)?.y} r={8 * frame.scale} fill="#bce8ca" stroke="#24313a" strokeWidth={3 * frame.scale} /> : null}
            </Svg> : null}
          </Pressable>
          <View style={styles.nudge}>
            <Button title="Fit home" variant="secondary" onPress={() => setFocusRoom(false)} />
            {mode !== 'device' && room?.geometry.length ? <Button title="Focus room" variant="secondary" onPress={() => setFocusRoom(true)} /> : null}
          </View>
          {mode === 'shape' && vertex !== null ? <View style={styles.nudge}>
            <Text style={[styles.description, styles.flex]}>Corner {vertex + 1}</Text>
            {([{ label: 'Move corner left', icon: 'arrow-back', dx: -10, dy: 0 }, { label: 'Move corner up', icon: 'arrow-up', dx: 0, dy: -10 }, { label: 'Move corner down', icon: 'arrow-down', dx: 0, dy: 10 }, { label: 'Move corner right', icon: 'arrow-forward', dx: 10, dy: 0 }] as const).map(({ label, icon, dx, dy }) => <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={() => setPoints((previous) => previous.map((point, index) => index === vertex ? { x: point.x + dx, y: point.y + dy } : point))} style={styles.nudgeButton}><Icon name={icon} size={18} /></Pressable>)}
          </View> : null}
          {mode === 'shape' && vertex !== null ? <View style={styles.nudge}>
            <Button title="Add corner after" variant="secondary" onPress={() => {
              const next = points[(vertex + 1) % points.length];
              const point = points[vertex];
              setPoints((previous) => [...previous.slice(0, vertex + 1), { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 }, ...previous.slice(vertex + 1)]);
              setVertex(vertex + 1);
            }} />
            {points.length > 3 ? <Button title="Remove corner" variant="danger" onPress={() => { setPoints((previous) => previous.filter((_, index) => index !== vertex)); setVertex(null); }} /> : null}
          </View> : null}
          {mode === 'draw' && points.length ? <Button title="Undo last corner" variant="secondary" icon="arrow-undo-outline" onPress={() => setPoints((previous) => previous.slice(0, -1))} /> : null}
          {mode === 'shape' && !points.length ? <Text style={styles.description}>This room has no outline yet. Choose Draw to create one.</Text> : null}
          {mode === 'device' && !devices.some((item) => item.ersId) ? <Text style={styles.description}>No registered devices are available to place.</Text> : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Text style={styles.subtle}>The app checks for changes before saving; simultaneous edits can still overwrite each other.</Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: colors.borderSoft, paddingHorizontal: spacing.sm },
  headerButton: { minWidth: 44, minHeight: 54, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  subtle: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  save: { color: colors.primaryLight, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  content: { padding: spacing.lg, gap: spacing.md },
  editorContent: { gap: spacing.md },
  description: { color: colors.muted, lineHeight: 20 },
  chips: { gap: spacing.sm },
  input: { color: colors.text, backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, minHeight: 48, fontSize: 16 },
  canvas: { borderRadius: radii.xl, overflow: 'hidden', backgroundColor: '#24313a', borderWidth: 1, borderColor: colors.borderSoft },
  nudge: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  nudgeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radii.md, backgroundColor: colors.surface },
  error: { color: colors.danger },
});

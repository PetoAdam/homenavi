import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { GestureDetector, useCompetingGestures, useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Line, Polyline } from 'react-native-svg';

import { DashboardWidget, WidgetFrame } from '@/components/dashboard/DashboardWidgets';
import { fitWidgetLayout } from '@/components/dashboard/fitWidgetLayout';
import { Button, EmptyState, HnSwitch, Icon } from '@/components/ui/primitives';
import { Screen } from '@/components/ui/Screen';
import { responsiveColumnCount } from '@/components/ui/ResponsiveGrid';
import { WidgetSettingsSheet } from '@/components/dashboard/WidgetSettings';
import { Sheet } from '@/components/ui/Sheet';
import { CacheAge } from '@/components/ui/CacheAge';
import { LoadingSkeleton } from '@/components/ui/Skeletons';
import { useToast } from '@/components/ui/Toast';
import { createIdempotencyKey } from '@/lib/pkce';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { addDashboardWidget, formatDeviceSummary, getMobileDashboardItems, moveMobileWidget, removeDashboardWidget, reorderMobileDashboard, resizeMobileWidget, smartLayoutMobileDashboard, summarizeDevices } from '@/shared/core';
import { colors, radii, spacing } from '@/theme/tokens';

type SaveSettings = (instanceId: string, settings: Record<string, unknown>) => Promise<{ ok: boolean; conflict?: boolean; error?: string }>;
type WidgetBox = { x: number; y: number; width: number; height: number };
type DragSession = { id: string; sourceIndex: number; ids: string[]; boxes: Record<string, WidgetBox>; signature: string; mode: string };
type DragPreview = { id: string; sourceIndex: number; targetIndex: number; ids: string[] };
const GRID_ROW_HEIGHT = 50;
const GRID_ROW_PITCH = GRID_ROW_HEIGHT + spacing.md / 4;

function targetIndexForDrag(session: DragSession, dx: number, dy: number) {
  const from = session.boxes[session.id];
  if (!from) return session.sourceIndex;
  const x = from.x + from.width / 2 + dx, y = from.y + from.height / 2 + dy;
  return session.ids.reduce((best, id, candidate) => {
    const box = session.boxes[id], current = session.boxes[session.ids[best]];
    if (!box || !current) return best;
    const distance = (x - box.x - box.width / 2) ** 2 + (y - box.y - box.height / 2) ** 2;
    const bestDistance = (x - current.x - current.width / 2) ** 2 + (y - current.y - current.height / 2) ** 2;
    return distance < bestDistance ? candidate : best;
  }, session.sourceIndex);
}

function movedIds(ids: string[], from: number, to: number) {
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

function HeightIcon() {
  return <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}><Line x1="5" y1="2" x2="19" y2="2" stroke={colors.muted} strokeWidth={2} /><Line x1="5" y1="22" x2="19" y2="22" stroke={colors.muted} strokeWidth={2} /><Line x1="12" y1="5" x2="12" y2="19" stroke={colors.muted} strokeWidth={2} /><Polyline points="8,9 12,5 16,9" fill="none" stroke={colors.muted} strokeWidth={2} /><Polyline points="8,15 12,19 16,15" fill="none" stroke={colors.muted} strokeWidth={2} /></Svg>;
}

function DraggableWidget({ item, editing, width, left, columns, scrollGesture, onMove, onDragStart, onDragMove, onDragEnd, onResize, onRemove, onSaveSettings, onContentHeight, title }: { item: any; editing: boolean; width: number | `${number}%`; left: number; columns: number; scrollGesture: ReturnType<typeof useNativeGesture>; onMove: (delta: number) => void; onDragStart: (held: boolean) => void; onDragMove: (dx: number, dy: number) => void; onDragEnd: (dx: number, dy: number, canceled: boolean) => void; onResize: (dimension: 'w' | 'h', delta: number) => void; onRemove: () => void; onSaveSettings?: SaveSettings; onContentHeight: (height: number) => void; title: string }) {
  const translateY = useSharedValue(0);
  const translateX = useSharedValue(0);
  const [dragging, setDragging] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const activeGesture = useSharedValue(0);
  const canEditSettings = ['homenavi.weather', 'homenavi.device', 'homenavi.device.multi', 'homenavi.device.graph', 'homenavi.group.controls', 'homenavi.map', 'homenavi.automation.manual_trigger'].includes(item.widgetType);
  const directDrag = usePanGesture({
    testID: `dashboard-drag-direct-${item.instanceId}`,
    enabled: editing,
    minDistance: 6,
    maxPointers: 1,
    shouldCancelWhenOutside: false,
    block: scrollGesture,
    onActivate: () => { activeGesture.set(1); scheduleOnRN(setDragging, true); scheduleOnRN(onDragStart, false); },
    onUpdate: (event) => { if (activeGesture.value === 1) { translateX.set(event.translationX); translateY.set(event.translationY); scheduleOnRN(onDragMove, event.translationX, event.translationY); } },
    onDeactivate: (event) => {
      if (activeGesture.value !== 1) return;
      activeGesture.set(0);
      scheduleOnRN(onDragEnd, event.translationX, event.translationY, event.canceled);
      translateX.set(withTiming(0, { duration: 120 }));
      translateY.set(withTiming(0, { duration: 120 }));
      scheduleOnRN(setDragging, false);
    },
  });
  const heldDrag = usePanGesture({
    testID: `dashboard-drag-hold-${item.instanceId}`,
    enabled: editing,
    activateAfterLongPress: 350,
    maxPointers: 1,
    shouldCancelWhenOutside: false,
    block: scrollGesture,
    onActivate: () => { activeGesture.set(2); scheduleOnRN(setDragging, true); scheduleOnRN(onDragStart, true); },
    onUpdate: (event) => { if (activeGesture.value === 2) { translateX.set(event.translationX); translateY.set(event.translationY); scheduleOnRN(onDragMove, event.translationX, event.translationY); } },
    onDeactivate: (event) => {
      if (activeGesture.value !== 2) return;
      activeGesture.set(0);
      scheduleOnRN(onDragEnd, event.translationX, event.translationY, event.canceled);
      translateX.set(withTiming(0, { duration: 120 }));
      translateY.set(withTiming(0, { duration: 120 }));
      scheduleOnRN(setDragging, false);
    },
  });
  const drag = useCompetingGestures(directDrag, heldDrag);
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateX: translateX.value }, { translateY: translateY.value }] }));
  return (
    <Animated.View testID="dashboard-grid-item" style={[styles.gridItem, { width, left, top: item.y * GRID_ROW_PITCH, height: item.height * GRID_ROW_HEIGHT }, dragging && styles.dragging, dragStyle]}>
      <WidgetFrame weather={item.widgetType === 'homenavi.weather'}>
        {editing ? (
          <View style={styles.editRow}>
            <GestureDetector gesture={drag} touchAction="none"><View accessibilityRole="adjustable" accessibilityLabel={`Drag ${title}`} accessibilityHint="Drag the handle, or touch and hold first. Swipe up or down with a screen reader to reorder." accessibilityActions={[{ name: 'increment', label: 'Move down' }, { name: 'decrement', label: 'Move up' }]} onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === 'increment') onMove(1); else if (event.nativeEvent.actionName === 'decrement') onMove(-1); }} style={[styles.handle, dragging && styles.handleActive]}><Icon name="reorder-three" size={24} /></View></GestureDetector>
            {canEditSettings ? <Pressable accessibilityRole="button" accessibilityLabel={`${title} settings`} onPress={() => setSettingsOpen(true)} style={styles.editButton}><Icon name="settings-outline" size={18} /></Pressable> : null}
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${title}`} onPress={onRemove} style={styles.editButton}><Icon name="trash-outline" size={18} color={colors.danger} /></Pressable>
            <View style={styles.resizeRow}>
              {columns > 1 ? <><Icon name="swap-horizontal-outline" size={18} color={colors.muted} /><Pressable accessibilityRole="button" accessibilityLabel={`Make ${title} narrower`} onPress={() => onResize('w', -1)} style={styles.editButton}><Icon name="remove" size={18} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Make ${title} wider`} onPress={() => onResize('w', 1)} style={styles.editButton}><Icon name="add" size={18} /></Pressable></> : null}
              <HeightIcon /><Pressable accessibilityRole="button" accessibilityLabel={`Make ${title} shorter`} onPress={() => onResize('h', -1)} style={styles.editButton}><Icon name="remove" size={18} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Make ${title} taller`} onPress={() => onResize('h', 1)} style={styles.editButton}><Icon name="add" size={18} /></Pressable>
            </View>
          </View>
        ) : null}
        <View testID={`widget-content-${item.instanceId}`} onLayout={(event) => onContentHeight(event.nativeEvent.layout.height)} style={styles.widgetContent}><DashboardWidget item={item} editing={editing} onSaveSettings={onSaveSettings} /></View>
      </WidgetFrame>
      <WidgetSettingsSheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} instanceId={item.instanceId} widgetType={item.widgetType} settings={item.settings || {}} onSaveSettings={onSaveSettings} />
    </Animated.View>
  );
}

export default function HomeScreen() {
  const { user } = useSession();
  const { loading, devices, dashboard, widgetCatalog, saveDashboardDoc, offline, error, refresh, missingOfflineDomains, domainErrors } = useHomeData();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const isEditing = editing && !offline;
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [layoutToolsOpen, setLayoutToolsOpen] = useState(false);
  const [layoutOptions, setLayoutOptions] = useState({ reorganize: true, growWidths: false, shrinkWidths: false, growHeights: false, shrinkHeights: false });
  const [pendingDoc, setPendingDoc] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [gridWidth, setGridWidth] = useState(0);
  const [contentHeights, setContentHeights] = useState<Record<string, number>>({});
  const dragSession = useRef<DragSession | null>(null);
  const [preview, setPreview] = useState<DragPreview | null>(null);
  const scrollGesture = useNativeGesture({});
  const settingsSavingRef = useRef(false);
  const currentDashboard = useMemo(() => (pendingDoc ? { ...dashboard, doc: pendingDoc } : dashboard), [dashboard, pendingDoc]);
  const columns = responsiveColumnCount(gridWidth);
  const mode = String(columns);
  const items = useMemo(() => fitWidgetLayout(currentDashboard ? getMobileDashboardItems(currentDashboard, mode) : [], contentHeights, GRID_ROW_HEIGHT, spacing.lg * 2 + 2), [currentDashboard, mode, contentHeights]);
  const signature = JSON.stringify([gridWidth, offline, items.map((item) => [item.instanceId, item.x, item.y, item.width, item.height])]);
  const latest = useRef({ currentDashboard, mode, signature });
  useLayoutEffect(() => { latest.current = { currentDashboard, mode, signature }; }, [currentDashboard, mode, signature]);
  const activePreview = isEditing ? preview : null;
  const previewItems = useMemo(() => {
    if (!activePreview || activePreview.sourceIndex === activePreview.targetIndex) return items;
    const doc = reorderMobileDashboard(currentDashboard, movedIds(activePreview.ids, activePreview.sourceIndex, activePreview.targetIndex), mode);
    return fitWidgetLayout(getMobileDashboardItems({ ...currentDashboard, doc }, mode), contentHeights, GRID_ROW_HEIGHT, spacing.lg * 2 + 2);
  }, [activePreview, currentDashboard, items, mode, contentHeights]);
  const previewById = useMemo(() => new Map(previewItems.map((item) => [item.instanceId, item])), [previewItems]);
  const placeholderItem = activePreview ? previewById.get(activePreview.id) : undefined;
  const summary = formatDeviceSummary(summarizeDevices(devices));
  const catalogName = (type: string) => widgetCatalog.find((entry) => entry.id === type)?.display_name || 'Widget';

  useEffect(() => {
    if (!pendingDoc || saving) return;
    const timer = setTimeout(async () => {
      setSaving(true);
      try {
        const result = await saveDashboardDoc(pendingDoc);
        if (result.ok) setPendingDoc((current: any) => current === pendingDoc ? null : current);
        else {
          setPendingDoc(null);
          toast(result.error || 'Dashboard changes could not be saved.', 'error');
        }
      } catch {
        setPendingDoc(null);
        toast('Dashboard changes could not be saved.', 'error');
      } finally {
        setSaving(false);
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [pendingDoc, saving, saveDashboardDoc, toast]);

  const change = (doc: any, message?: string) => {
    if (offline) { toast('Dashboard editing is unavailable offline.', 'error'); return; }
    if (settingsSavingRef.current) { toast('Wait for widget settings to finish saving.', 'error'); return; }
    setPendingDoc(doc);
    if (message) toast(message, 'success');
  };

  const startDrag = (id: string, sourceIndex: number, held: boolean) => {
    if (gridWidth <= 0) return;
    const ids = items.map((item) => item.instanceId);
    const columnWidth = (gridWidth - spacing.md * (columns - 1)) / columns;
    const boxes = Object.fromEntries(items.map((item) => [item.instanceId, { x: item.x * (columnWidth + spacing.md), y: item.y * GRID_ROW_PITCH, width: columnWidth * item.width + spacing.md * (item.width - 1), height: item.height * GRID_ROW_HEIGHT }]));
    dragSession.current = { id, sourceIndex, ids, boxes, signature, mode };
    setPreview({ id, sourceIndex, targetIndex: sourceIndex, ids });
    if (held && Platform.OS !== 'web') Vibration.vibrate(10);
  };
  const moveDrag = (dx: number, dy: number) => {
    const session = dragSession.current;
    if (!session) return;
    const targetIndex = targetIndexForDrag(session, dx, dy);
    setPreview((current) => current && current.id === session.id && current.targetIndex !== targetIndex ? { ...current, targetIndex } : current);
  };
  const endDrag = (dx: number, dy: number, canceled: boolean) => {
    const session = dragSession.current;
    dragSession.current = null;
    setPreview(null);
    if (!session || canceled) return;
    if (latest.current.mode !== session.mode || latest.current.signature !== session.signature) {
      toast('Dashboard changed during the drag. Please try again.', 'error');
      return;
    }
    const targetIndex = targetIndexForDrag(session, dx, dy);
    if (targetIndex === session.sourceIndex) return;
    change(reorderMobileDashboard(latest.current.currentDashboard, movedIds(session.ids, session.sourceIndex, targetIndex), session.mode), `${catalogName(items[session.sourceIndex]?.widgetType)} moved`);
  };

  const saveSettings: SaveSettings = async (instanceId, settings) => {
    if (offline || pendingDoc || saving || settingsSavingRef.current) {
      return { ok: false, error: 'Wait for dashboard changes to finish saving before editing settings.' };
    }
    let doc = dashboard?.doc;
    if (typeof doc === 'string') {
      try { doc = JSON.parse(doc); } catch { return { ok: false, error: 'Dashboard settings are unavailable.' }; }
    }
    if (!doc || !Array.isArray(doc.items) || !doc.items.some((item: any) => item?.instance_id === instanceId)) {
      return { ok: false, error: 'Widget is no longer available.' };
    }
    settingsSavingRef.current = true;
    setSettingsSaving(true);
    try {
      return await saveDashboardDoc({ ...doc, items: doc.items.map((item: any) => item?.instance_id === instanceId ? { ...item, settings } : item) });
    } catch {
      return { ok: false, error: 'Widget settings could not be saved.' };
    } finally {
      settingsSavingRef.current = false;
      setSettingsSaving(false);
    }
  };

  if (loading && !dashboard) return <Screen showOffline={false}><LoadingSkeleton variant="home" label="your home" /></Screen>;

  return (
    <Screen
      title={`Welcome back${user?.first_name ? `, ${user.first_name}` : ''}`}
      subtitle={summary}
      scrollGesture={scrollGesture}
      headerAccessory={<View style={styles.headerActions}>{isEditing ? <Pressable accessibilityRole="button" accessibilityLabel="Add widget" onPress={() => setCatalogOpen(true)} style={styles.headerButton}><Icon name="add-circle-outline" size={25} color={colors.primaryLight} /></Pressable> : null}<Pressable accessibilityRole="button" accessibilityLabel={isEditing ? 'Done editing dashboard' : 'Edit dashboard'} accessibilityState={{ disabled: !dashboard || offline || settingsSaving }} disabled={!dashboard || offline || settingsSaving} onPress={() => { if (settingsSavingRef.current) return; setEditing(!isEditing); setCatalogOpen(false); setLayoutToolsOpen(false); }} style={({ pressed }) => [styles.headerButton, (!dashboard || offline || settingsSaving) && styles.disabled, pressed && styles.headerPressed]}><Icon name={isEditing ? 'checkmark' : 'create-outline'} size={22} color={colors.primaryLight} /></Pressable></View>}
    >
      <CacheAge domains={[{ domain: 'dashboard', label: 'Dashboard' }, { domain: 'devices', label: 'Device state' }]} />
      {offline && dashboard?.offline_omitted_widgets > 0 ? <Text style={styles.editNotice}>Some widgets are unavailable offline.</Text> : null}
      {isEditing ? (
        <View style={styles.editPanel}>
          <View style={styles.hintRow}><Text style={styles.editNotice}>Drag the handle to move. Use − / + to resize and the gear for settings.{saving ? ' Saving…' : ''}</Text><Pressable accessibilityRole="button" accessibilityLabel="Smart layout" onPress={() => setLayoutToolsOpen(true)} style={styles.headerButton}><Icon name="sparkles-outline" size={23} color={colors.primaryLight} /></Pressable></View>
          {catalogOpen ? <Sheet visible title="Add widget" onClose={() => setCatalogOpen(false)}>
            <View style={styles.catalog}>
              {widgetCatalog.map((entry) => {
                const webOnly = entry.source === 'integration';
                return (
                  <Pressable key={entry.id} accessibilityRole="button" accessibilityLabel={`Add ${entry.display_name}${webOnly ? ', opens in web app' : ''}`} onPress={() => { change(addDashboardWidget(currentDashboard, entry, `${entry.id.split('.').pop()}-${createIdempotencyKey().slice(0, 8)}`), `${entry.display_name} added`); setCatalogOpen(false); }} style={styles.catalogItem}>
                    <Text style={styles.catalogTitle}>{entry.display_name}</Text>
                    <Text style={styles.catalogText}>{entry.description}</Text>
                    {webOnly ? <Text style={styles.catalogText}>Opens in web app · Separate sign-in may be required</Text> : null}
                  </Pressable>
                );
              })}
            </View>
          </Sheet> : null}
          {layoutToolsOpen ? <Sheet visible title="Smart layout" subtitle={`Arrange the ${columns}-column dashboard`} onClose={() => setLayoutToolsOpen(false)}>
            <Text style={styles.layoutHelp}>Choose how to arrange and size widgets. Only this column layout changes.</Text>
            {([{ key: 'reorganize', label: 'Rearrange widgets' }, { key: 'growWidths', label: 'Expand widths to fill space' }, { key: 'shrinkWidths', label: 'Reduce widths to preferred size' }, { key: 'growHeights', label: 'Expand heights to fill gaps' }, { key: 'shrinkHeights', label: 'Reduce heights to preferred size' }] as const).map(({ key, label }) => <View key={key} style={styles.optionRow}><Text style={styles.optionLabel}>{label}</Text><HnSwitch label={label} value={layoutOptions[key]} onChange={(value) => setLayoutOptions((previous) => ({ ...previous, [key]: value }))} /></View>)}
            <Button title="Apply smart layout" onPress={() => { change(smartLayoutMobileDashboard(currentDashboard, widgetCatalog, mode, layoutOptions)); setLayoutToolsOpen(false); }} />
          </Sheet> : null}
        </View>
      ) : null}
      {error && !items.length ? <EmptyState icon="alert-circle-outline" title="Dashboard unavailable" message={error} actionLabel="Try again" onAction={refresh} /> : null}
      {!error && !items.length ? <EmptyState icon="grid-outline" title={(offline && (missingOfflineDomains?.includes('dashboard') || dashboard?.offline_omitted_widgets > 0)) || domainErrors?.dashboard ? 'Dashboard unavailable' : 'No widgets yet'} message={offline || domainErrors?.dashboard ? 'Reconnect to load your dashboard.' : 'Add widgets to build your mobile dashboard.'} actionLabel={offline || domainErrors?.dashboard ? undefined : 'Add widget'} onAction={() => { setEditing(true); setCatalogOpen(true); }} /> : null}
      <View testID="dashboard-grid" onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)} style={[styles.grid, { height: previewItems.reduce((height, item) => Math.max(height, item.y * GRID_ROW_PITCH + item.height * GRID_ROW_HEIGHT + spacing.md), 0) }]}>
        {placeholderItem ? <View testID="dashboard-drop-preview" pointerEvents="none" style={[styles.dropPreview, { left: gridWidth ? placeholderItem.x * ((gridWidth - spacing.md * (columns - 1)) / columns + spacing.md) : 0, top: placeholderItem.y * GRID_ROW_PITCH, width: gridWidth ? (gridWidth - spacing.md * (columns - 1)) / columns * placeholderItem.width + spacing.md * (placeholderItem.width - 1) : '100%', height: placeholderItem.height * GRID_ROW_HEIGHT }]} /> : null}
        {items.map((item, index) => {
          const visual = activePreview && activePreview.id !== item.instanceId ? previewById.get(item.instanceId) || item : item;
          return (
          <DraggableWidget
            key={item.instanceId}
            item={visual}
            editing={isEditing}
            width={gridWidth ? (gridWidth - spacing.md * (columns - 1)) / columns * visual.width + spacing.md * (visual.width - 1) : '100%'}
            left={gridWidth ? visual.x * ((gridWidth - spacing.md * (columns - 1)) / columns + spacing.md) : 0}
            columns={columns}
            scrollGesture={scrollGesture}
            onSaveSettings={!offline ? saveSettings : undefined}
            onContentHeight={(height) => { if (height > 0) setContentHeights((current) => Math.abs((current[item.instanceId] || 0) - height) < 1 ? current : { ...current, [item.instanceId]: height }); }}
            title={catalogName(item.widgetType)}
            onMove={(delta) => change(moveMobileWidget(currentDashboard, item.instanceId, delta, mode), `${catalogName(item.widgetType)} moved`)}
            onResize={(dimension, delta) => change(resizeMobileWidget(currentDashboard, item.instanceId, dimension, delta, mode, item.height))}
            onDragStart={(held) => startDrag(item.instanceId, index, held)}
            onDragMove={moveDrag}
            onDragEnd={endDrag}
            onRemove={() => change(removeDashboardWidget(currentDashboard, item.instanceId), `${catalogName(item.widgetType)} removed`)}
          />
        ); })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  disabled: { opacity: 0.35 },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerPressed: { opacity: 0.55 },
  dragging: { zIndex: 10, opacity: 0.92 },
  editPanel: { marginBottom: spacing.md },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  editNotice: { color: '#e4f1e4', fontSize: 13, lineHeight: 19, flex: 1 },
  catalog: { gap: spacing.sm },
  catalogItem: { padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, minHeight: 44 },
  catalogTitle: { color: colors.text, fontWeight: '700', fontSize: 14 },
  catalogText: { color: colors.muted, fontSize: 12, marginTop: 3 },
  grid: { position: 'relative' },
  gridItem: { position: 'absolute' },
  dropPreview: { position: 'absolute', borderRadius: radii.card, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.primaryLight, backgroundColor: 'rgba(144, 219, 171, 0.14)' },
  headerActions: { flexDirection: 'row' },
  widgetContent: { flexShrink: 0 },
  editRow: { position: 'absolute', zIndex: 5, top: 0, right: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2, maxWidth: '100%', backgroundColor: colors.surfaceDeep, borderRadius: radii.md },
  resizeRow: { flexDirection: 'row', alignItems: 'center' },
  layoutHelp: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  optionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  optionLabel: { color: colors.text, flex: 1, fontSize: 14 },
  handle: { width: 48, height: 44, borderRadius: radii.sm, borderWidth: 1, borderColor: 'rgba(182,247,193,0.5)', backgroundColor: '#3a554e', alignItems: 'center', justifyContent: 'center' },
  handleActive: { backgroundColor: colors.primary, borderColor: colors.primaryLight },
  editTitle: { color: colors.text, fontWeight: '700', fontSize: 14 },
  editButton: { width: 44, height: 44, borderRadius: radii.sm, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
});

import { Fragment, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, useNativeGesture } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Path, Pattern, Polygon, Rect, Text as SvgText } from 'react-native-svg';

import { Icon, IconName } from '@/components/ui/primitives';
import { computeEdgesToRender, describeDeviceNode, webNodeBodyText, webNodeSubtitle, webNodeTitle } from '@/shared/core';
import { colors, spacing } from '@/theme/tokens';
import { readWorkflowGraph, workflowNodeSummary, workflowNodeTitle } from './workflowGraph';
import { addConnection, removeConnection, replaceNodeData, sameDefinition, saveWorkflow, WorkflowClient } from './workflowEdit';
import { WorkflowNodeSheet } from './WorkflowNodeSheet';
import { ConnectionInput, ConnectionOutput, ConnectionPreview, connectionTargetAt, useConnectionPreview } from './WorkflowConnectionGesture';
import { confirmWorkflow } from './workflowConfirm';

const WIDTH = 190;
const HEADER_HEIGHT = 40;
const HEIGHT = 72;
const PAD = 32;
const GRID_SIZE = 28;
const EMPTY_NAMES = new Map<string, string>();

function nodeIcon(kind: string): IconName {
  switch (kind.toLowerCase()) {
  case 'trigger.manual': return 'hand-left-outline';
  case 'trigger.schedule': return 'time-outline';
  case 'trigger.device_state': return 'flash-outline';
  case 'action.send_command': return 'paper-plane-outline';
  case 'action.notify_email': return 'mail-outline';
  case 'action.integration': return 'extension-puzzle-outline';
  case 'logic.if': return 'git-branch-outline';
  case 'logic.for': return 'repeat-outline';
  case 'logic.sleep': return 'moon-outline';
  default: return 'ellipse-outline';
  }
}

type Props = { name: string; definition: unknown; visible: boolean; onClose: () => void; deviceNames?: Map<string, string>; deviceOptions?: { id: string; name: string; raw?: unknown }[]; groupOptions?: { id: string; name: string; members?: unknown[] }[]; tagOptions?: { id: string; name: string; members?: unknown[] }[]; workflowId?: string; client?: WorkflowClient; onSaved?: () => void };

export function WorkflowView(props: Props) {
  return props.visible ? <WorkflowEditor {...props} /> : null;
}

function WorkflowEditor({ name, definition, visible, onClose, deviceNames = EMPTY_NAMES, deviceOptions = [], groupOptions = [], tagOptions = [], workflowId, client, onSaved }: Props) {
  const [draft, setDraft] = useState<unknown>(definition);
  const baseline = useRef<unknown>(definition);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [connectSource, setConnectSource] = useState<string | null>(null);
  const horizontalScroll = useNativeGesture({});
  const verticalScroll = useNativeGesture({});
  const preview = useConnectionPreview();
  const graph = useMemo(() => readWorkflowGraph(client ? draft : definition), [client, definition, draft]);
  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const fitted = useRef(false);
  const selected = graph.nodes.find((node) => node.id === selectedId);
  const minX = graph.nodes.length ? Math.min(...graph.nodes.map((node) => node.x)) : 0;
  const minY = graph.nodes.length ? Math.min(...graph.nodes.map((node) => node.y)) : 0;
  const positions = graph.nodes.map((node) => ({ ...node, left: node.x - minX + PAD, top: node.y - minY + PAD }));
  const paths = computeEdgesToRender({
    nodes: positions.map((node) => ({ ...node, x: node.left, y: node.top })),
    edges: graph.edges,
    nodeWidth: WIDTH,
    nodeHeaderHeight: HEADER_HEIGHT,
  });
  const width = Math.max(300, ...positions.map((node) => node.left + WIDTH + PAD));
  const height = Math.max(180, ...positions.map((node) => node.top + HEIGHT + PAD));
  const canvasWidth = Math.max(width * zoom, viewport.width);
  const canvasHeight = Math.max(height * zoom, viewport.height);
  const offsetX = Math.max(0, (canvasWidth - width * zoom) / 2);
  const offsetY = Math.max(0, (canvasHeight - height * zoom) / 2);
  const inputs = positions.map((node) => ({ id: node.id, x: offsetX + node.left * zoom, y: offsetY + (node.top + HEADER_HEIGHT / 2) * zoom }));
  const outputs = positions.map((node) => ({ id: node.id, x: offsetX + (node.left + WIDTH) * zoom, y: offsetY + (node.top + HEADER_HEIGHT / 2) * zoom }));
  const closeNow = () => { setSelectedId(null); setConnectSource(null); setZoom(1); fitted.current = false; onClose(); };
  const close = () => {
    if (saving) return;
    if (dirty) confirmWorkflow({ title: 'Discard changes?', message: 'Your workflow changes have not been saved.', cancelLabel: 'Keep editing', confirmLabel: 'Discard', onConfirm: closeNow });
    else closeNow();
  };
  const updateDraft = (next: unknown) => { setDraft(next); setDirty(!sameDefinition(next, baseline.current)); setError(''); };
  const rawDraft = () => typeof draft === 'string' ? JSON.parse(draft) : draft as Record<string, any>;
  const dropConnection = (source: string, x: number, y: number) => {
    const target = connectionTargetAt(inputs, x, y);
    if (!target) { setError('Connection cancelled. Release on a node input.'); return; }
    try { updateDraft(addConnection(rawDraft(), source, target)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Connection could not be added.'); }
  };
  const save = async () => {
    if (!client || !workflowId || saving) return;
    setSaving(true);
    setError('');
    try {
      const saved = await saveWorkflow(client, workflowId, baseline.current, draft);
      baseline.current = saved;
      setDraft(saved);
      setDirty(false);
      onSaved?.();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Workflow could not be saved.';
      setError(message);
      if (message.includes('changed on the server')) onSaved?.();
    }
    finally { setSaving(false); }
  };
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={selected ? () => {} : connectSource ? () => setConnectSource(null) : close} supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}>
      <GestureHandlerRootView style={styles.gestureRoot}>
      <SafeAreaView style={styles.root}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to automation" onPress={close} style={styles.backButton}>
            <Icon name="chevron-back" size={22} color={colors.primaryLight} />
          </Pressable>
          <View style={styles.heading}>
            <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>{name}</Text>
            <Text style={styles.headerSubtitle}>{client ? dirty ? 'Unsaved changes' : 'Workflow editor' : 'Read-only workflow'}</Text>
          </View>
          {client ? <Pressable accessibilityRole="button" accessibilityLabel="Save workflow" accessibilityState={{ disabled: !dirty || saving }} disabled={!dirty || saving} onPress={() => void save()} style={styles.backButton}><Text style={styles.saveText}>{saving ? '…' : 'Save'}</Text></Pressable> : null}
        </View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {dirty ? <Text style={styles.warning}>Save checks for remote changes, but simultaneous saves can still overwrite each other.</Text> : null}
        {connectSource ? <View style={styles.connectBanner}><Text style={styles.muted}>Choose a destination for {connectSource}. Branches connect in Then/Else or Body/After order.</Text><Pressable accessibilityRole="button" onPress={() => setConnectSource(null)}><Text style={styles.saveText}>Cancel</Text></Pressable></View> : null}
          <View style={styles.canvasWrap}>
            {!graph.valid || !graph.nodes.length ? <Text style={styles.empty}>{graph.valid ? 'This workflow has no nodes.' : 'Workflow graph is unavailable or invalid.'}</Text> : (
              <GestureDetector gesture={horizontalScroll} touchAction="auto"><ScrollView testID="workflow-viewport" horizontal style={styles.canvas} onLayout={(event) => {
                const next = { width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height };
                setViewport(next);
                if (!fitted.current && next.width > 0 && next.height > 0) {
                  fitted.current = true;
                  if (next.width >= width * 1.25 + 48 && next.height >= height * 1.25 + 48) setZoom(1.25);
                }
              }} nestedScrollEnabled>
                <GestureDetector gesture={verticalScroll} touchAction="auto"><ScrollView nestedScrollEnabled contentContainerStyle={{ width: canvasWidth, height: canvasHeight }}>
                  <View testID="workflow-canvas" style={{ width: canvasWidth, height: canvasHeight }}>
                    <Svg width={canvasWidth} height={canvasHeight} style={StyleSheet.absoluteFill} pointerEvents="none">
                      <Defs><Pattern id="workflow-grid" x={offsetX + (PAD - minX) * zoom} y={offsetY + (PAD - minY) * zoom} width={GRID_SIZE * zoom} height={GRID_SIZE * zoom} patternUnits="userSpaceOnUse"><Circle cx={1 * zoom} cy={1 * zoom} r={1 * zoom} fill="rgba(255,255,255,0.09)" /></Pattern></Defs>
                      <Rect width={canvasWidth} height={canvasHeight} fill="url(#workflow-grid)" />
                      {paths.filter((edge) => edge !== null).map((edge, index) => (
                        <Fragment key={edge.key}>
                          <Path testID={`workflow-edge-${edge.key}`} d={`M ${offsetX + edge.x1 * zoom} ${offsetY + edge.y1 * zoom} C ${offsetX + edge.c1x * zoom} ${offsetY + edge.y1 * zoom}, ${offsetX + edge.c2x * zoom} ${offsetY + edge.y2 * zoom}, ${offsetX + edge.x2 * zoom} ${offsetY + edge.y2 * zoom}`} stroke="rgba(189,220,203,0.48)" strokeWidth={2 * zoom} fill="none" />
                          <Polygon points={`${offsetX + edge.x2 * zoom},${offsetY + edge.y2 * zoom} ${offsetX + (edge.x2 - (edge.x2 >= edge.x1 ? 7 : -7)) * zoom},${offsetY + (edge.y2 - 3.5) * zoom} ${offsetX + (edge.x2 - (edge.x2 >= edge.x1 ? 7 : -7)) * zoom},${offsetY + (edge.y2 + 3.5) * zoom}`} fill="rgba(189,220,203,0.6)" />
                          {graph.edges[index]?.label ? <SvgText testID={`workflow-edge-label-${edge.key}`} x={offsetX + (edge.x1 + edge.x2) * zoom / 2} y={offsetY + ((edge.y1 + edge.y2) / 2 - 5) * zoom} fill={colors.muted} fontSize={11 * zoom} textAnchor="middle">{graph.edges[index].label}</SvgText> : null}
                        </Fragment>
                      ))}
                      {client ? <ConnectionPreview preview={preview} /> : null}
                    </Svg>
                    {positions.map((node) => {
                      const description = describeDeviceNode(node, deviceNames);
                      const title = webNodeTitle(node.kind);
                      const subtitle = node.kind.toLowerCase() === 'trigger.schedule' ? 'Schedule' : description?.subtitle ?? webNodeSubtitle(node);
                      const body = node.kind.toLowerCase() === 'trigger.manual' ? 'Starts when run manually' : description?.bodyText ?? (webNodeBodyText(node) || workflowNodeSummary(node));
                      return (
                        <Pressable key={node.id} accessibilityRole="button" accessibilityLabel={`${workflowNodeTitle(node.kind)}, node ${node.id}`} accessibilityHint={connectSource ? 'Connect to this step' : 'Edit node and connections'} disabled={saving} onPress={() => {
                          if (!connectSource) { setSelectedId(node.id); return; }
                          try { updateDraft(addConnection(rawDraft(), connectSource, node.id)); setConnectSource(null); }
                          catch (e) { setError(e instanceof Error ? e.message : 'Connection could not be added.'); }
                        }} style={[styles.node, { left: offsetX + node.left * zoom, top: offsetY + node.top * zoom, width: WIDTH * zoom, height: HEIGHT * zoom, borderRadius: 14 * zoom }]}>
                          <View style={[styles.nodeHeader, { height: HEADER_HEIGHT * zoom, paddingHorizontal: 10 * zoom, gap: 5 * zoom }]}>
                            <View style={[styles.nodeIcon, { width: 25 * zoom, height: 25 * zoom, borderRadius: 8 * zoom }]}><Icon name={nodeIcon(node.kind)} size={14 * zoom} color={colors.primaryLight} /></View>
                            <Text numberOfLines={1} style={[styles.nodeTitle, { fontSize: 14 * zoom }]}>{title}</Text>
                            <Text numberOfLines={1} style={[styles.nodeSubtitle, { fontSize: 11 * zoom }]}>{subtitle}</Text>
                          </View>
                          <View style={[styles.nodeBody, { paddingHorizontal: 10 * zoom, paddingVertical: 2 * zoom }]}>
                            <Text numberOfLines={2} style={[styles.nodeBodyText, { fontSize: 12 * zoom, lineHeight: 14 * zoom }]}>{body}</Text>
                          </View>
                        </Pressable>
                      );
                    })}
                    {client && !saving && !connectSource ? <>
                      {inputs.map((anchor) => <ConnectionInput key={`input-${anchor.id}`} anchor={anchor} />)}
                      {outputs.map((anchor) => <ConnectionOutput key={`output-${anchor.id}`} anchor={anchor} preview={preview} horizontal={horizontalScroll} vertical={verticalScroll} onDrop={dropConnection} />)}
                    </> : null}
                  </View>
                </ScrollView></GestureDetector>
              </ScrollView></GestureDetector>
            )}
            {graph.valid && graph.nodes.length > 0 ? (
              <>
                <View style={styles.zoomGroup}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" accessibilityState={{ disabled: zoom <= 0.5 }} disabled={zoom <= 0.5} onPress={() => setZoom((value) => Math.max(0.5, value - 0.25))} style={styles.iconButton}><Icon name="remove" size={18} /></Pressable>
                  <Text style={styles.zoomText}>{Math.round(zoom * 100)}%</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" accessibilityState={{ disabled: zoom >= 1.5 }} disabled={zoom >= 1.5} onPress={() => setZoom((value) => Math.min(1.5, value + 0.25))} style={styles.iconButton}><Icon name="add" size={18} /></Pressable>
                </View>
                <View pointerEvents="none" style={styles.hint}><Text style={styles.muted}>{client ? 'Drag dots to connect · Drag canvas to explore' : 'Drag to explore · Tap a step'}</Text></View>
              </>
            ) : null}
          </View>
        <WorkflowNodeSheet node={selected} edges={graph.edges} editable={!!client && !saving} deviceOptions={deviceOptions} groupOptions={groupOptions} tagOptions={tagOptions} onClose={() => setSelectedId(null)} onApply={(data) => { if (!selected || !client) return; updateDraft(replaceNodeData(rawDraft(), selected.id, data)); setSelectedId(null); }} onConnect={() => { if (!selected || !client) return; setConnectSource(selected.id); setSelectedId(null); }} onRemove={(index) => {
          if (!client) return;
          confirmWorkflow({ title: 'Remove connection?', message: 'Removing a branch can change the order of the remaining branches.', cancelLabel: 'Cancel', confirmLabel: 'Remove', onConfirm: () => { try { updateDraft(removeConnection(rawDraft(), index)); } catch (e) { setError(e instanceof Error ? e.message : 'Connection could not be removed.'); } } });
        }} />
      </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  gestureRoot: { flex: 1 },
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, gap: spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  heading: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 18, fontWeight: '700', letterSpacing: -0.3 },
  headerSubtitle: { color: colors.muted, fontSize: 12, marginTop: 2 },
  muted: { color: colors.muted, fontSize: 12 },
  canvasWrap: { flex: 1, backgroundColor: '#222f38' },
  hint: { position: 'absolute', left: 12, bottom: 12, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, backgroundColor: 'rgba(36,46,58,0.92)' },
  zoomGroup: { position: 'absolute', top: 12, right: 12, flexDirection: 'row', alignItems: 'center', borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderSoft },
  zoomText: { color: colors.text, fontSize: 12, fontWeight: '600', minWidth: 38, textAlign: 'center' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  canvas: { flex: 1, backgroundColor: '#222f38' },
  node: { position: 'absolute', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  nodeHeader: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.borderSoft, backgroundColor: 'rgba(255,255,255,0.025)' },
  nodeIcon: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(57,170,121,0.18)' },
  nodeTitle: { color: colors.text, fontWeight: '700' },
  nodeSubtitle: { color: colors.muted, flex: 1, textAlign: 'right' },
  nodeBody: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(20,30,36,0.16)' },
  nodeBodyText: { color: colors.muted, fontWeight: '500' },
  empty: { color: colors.muted, padding: spacing.xl },
  details: { padding: spacing.lg, gap: spacing.md },
  detailCard: { padding: spacing.lg, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderSoft, gap: spacing.sm },
  sectionTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  detailRow: { paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.borderSoft, gap: 4 },
  fieldLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  fieldValue: { color: colors.text, fontSize: 14, lineHeight: 20 },
  connection: { color: colors.text, lineHeight: 20 },
  saveText: { color: colors.primaryLight, fontWeight: '700' },
  error: { color: colors.danger, padding: spacing.sm },
  warning: { color: colors.muted, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, fontSize: 12 },
  connectBanner: { padding: spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});

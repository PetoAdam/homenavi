import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Svg, { Polyline } from 'react-native-svg';

import { Button, Card, Chip, EmptyState, Icon, SegmentedControl } from '@/components/ui/primitives';
import { DeviceMetadataEditor } from '@/components/devices/DeviceMetadataEditor';
import { DevicePresentationSettings } from '@/components/devices/DevicePresentationSettings';
import { DeviceMaintenance } from '@/components/devices/DeviceMaintenance';
import { DeviceIdentityActions } from '@/components/devices/DeviceIdentityActions';
import { HistoryQueryOptions, type HistoryQuery } from '@/components/devices/HistoryQueryOptions';
import { Screen } from '@/components/ui/Screen';
import { useToast } from '@/components/ui/Toast';
import { backToDevices, useAccountSwipeBack } from '@/lib/useAccountSwipeBack';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { extractMetricSeries, normalizeHistoryPoints, unitForHistoryMetric } from '@/shared/core';
import { colors, spacing } from '@/theme/tokens';

const ranges = [{ label: '1 hour', hours: 1 }, { label: '6 hours', hours: 6 }, { label: '24 hours', hours: 24 }, { label: '7 days', hours: 168 }, { label: '30 days', hours: 720 }];
type Section = 'history' | 'advanced';

export function DeviceDetailsScreen() {
  const params = useLocalSearchParams<{ id?: string; section?: string }>();
  const { devices, offline } = useHomeData();
  const { client, profile } = useSession();
  const { swipe, scroll } = useAccountSwipeBack(backToDevices);
  const toast = useToast();
  const device = devices.find((item) => [item.key, item.hdpId, item.ersId].includes(params.id));
  const [section, setSection] = useState<Section>(params.section === 'advanced' ? 'advanced' : 'history');
  const [query, setQuery] = useState<HistoryQuery>({ hours: 24, limit: 500, order: 'desc' });
  const [queryOptions, setQueryOptions] = useState<'custom' | 'options' | null>(null);
  const [revision, setRevision] = useState(0);
  const [selectedMetric, setSelectedMetric] = useState('');
  const [chartWidth, setChartWidth] = useState(0);
  const [selection, setSelection] = useState<{ key: string; index: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const [showPresentation, setShowPresentation] = useState(false);
  const [history, setHistory] = useState<{ key: string; points: ReturnType<typeof normalizeHistoryPoints>; error: string } | null>(null);
  const historyId = device?.hdpId || '';
  const historyKey = `${historyId}:${JSON.stringify(query)}:${revision}`;
  const currentHistory = history?.key === historyKey ? history : null;
  const loading = section === 'history' && Boolean(client && historyId && !offline && !currentHistory);
  const error = currentHistory?.error || '';

  useEffect(() => {
    let active = true;
    if (section !== 'history' || !client || !historyId || offline) return () => { active = false; };
    const to = query.to || new Date().toISOString();
    const from = query.from || new Date(Date.parse(to) - (query.hours || 24) * 3600000).toISOString();
    void client.listStatePoints(historyId, { from, to, ...(query.limit === undefined ? {} : { limit: query.limit }), order: query.order }).then((result) => {
      if (!active) return;
      if (!result.success || !Array.isArray(result.data?.points)) { setHistory({ key: historyKey, points: [], error: result.error || 'History could not be loaded.' }); return; }
      setHistory({ key: historyKey, points: normalizeHistoryPoints(result.data.points), error: '' });
    }).catch((reason) => { if (active) setHistory({ key: historyKey, points: [], error: reason instanceof Error ? reason.message : 'History could not be loaded.' }); });
    return () => { active = false; };
  }, [client, historyId, historyKey, offline, query, section]);

  const metrics = useMemo(() => extractMetricSeries(currentHistory?.points || []), [currentHistory]);
  const metric = metrics.find((item) => item.key === selectedMetric) || metrics[0];
  const series = metric ? [...metric.series].filter((point: { ts: string; value: number | boolean }) => Number.isFinite(Date.parse(point.ts)) && Number.isFinite(Number(point.value))).sort((a: { ts: string }, b: { ts: string }) => Date.parse(a.ts) - Date.parse(b.ts)) : [];
  const values = series.map((point: { value: number | boolean }) => Number(point.value));
  const min = Math.min(...values), max = Math.max(...values);
  const firstTime = series.length ? Date.parse(series[0].ts) : 0;
  const lastTime = series.length ? Date.parse(series[series.length - 1].ts) : 0;
  const line = values.length > 1 ? values.map((value: number, index: number) => `${lastTime === firstTime ? index * 300 / (values.length - 1) : (Date.parse(series[index].ts) - firstTime) * 300 / (lastTime - firstTime)},${max === min ? 65 : 110 - (value - min) / (max - min) * 90}`).join(' ') : '';
  const selectionKey = `${historyKey}:${metric?.key || ''}`;
  const selectedPoint = selection?.key === selectionKey ? series[selection.index] : null;
  const unit = unitForHistoryMetric(device?.raw, metric?.key);
  const displayValue = (value: number | boolean) => `${typeof value === 'boolean' ? (value ? 'On' : 'Off') : value}${unit ? ` ${unit}` : ''}`;
  const openWeb = async () => {
    if (!profile?.baseUrl || profile.demo || !historyId) { toast('Full device settings are unavailable for this device.', 'error'); return; }
    try {
      const base = new URL(profile.baseUrl);
      if (!['http:', 'https:'].includes(base.protocol) || !base.host || base.username || base.password || base.search || base.hash) throw new Error('Invalid server address.');
      await WebBrowser.openBrowserAsync(`${profile.baseUrl.replace(/\/+$/, '')}/devices/${encodeURIComponent(historyId)}`);
    } catch { toast('The device page could not be opened.', 'error'); }
  };
  if (!device) return <GestureDetector gesture={swipe} touchAction="pan-y"><View style={styles.root}><Screen title="Device details" scrollGesture={scroll} headerAccessory={<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={backToDevices} style={styles.back}><Icon name="arrow-back" /></Pressable>}><EmptyState icon="alert-circle-outline" title="Device unavailable" message="This device could not be found in the current home." /></Screen></View></GestureDetector>;

  return <GestureDetector gesture={swipe} touchAction="pan-y"><View style={styles.root}><Screen title={device.name} subtitle={device.roomName || 'Device details'} scrollGesture={scroll} headerAccessory={<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={backToDevices} style={styles.back}><Icon name="arrow-back" /></Pressable>}>
    <SegmentedControl label="Device details sections" value={section} onChange={setSection} options={[{ value: 'history', label: 'History' }, { value: 'advanced', label: 'Advanced' }]} />
    {section === 'history' ? <View style={styles.content}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{ranges.map((range) => <Chip key={range.hours} label={range.label} selected={query.hours === range.hours && queryOptions !== 'custom'} onPress={() => { setQuery({ hours: range.hours, limit: query.limit, order: query.order }); setQueryOptions(null); }} />)}<Chip label="Custom" selected={queryOptions === 'custom' || Boolean(query.from)} onPress={() => setQueryOptions('custom')} /></ScrollView>
      {queryOptions ? <HistoryQueryOptions key={queryOptions} query={query} custom={queryOptions === 'custom'} onApply={(next) => { setQuery(next); setRevision((value) => value + 1); setQueryOptions(null); }} onClose={() => setQueryOptions(null)} /> : <Button title="History query options" variant="secondary" onPress={() => setQueryOptions(query.from ? 'custom' : 'options')} />}
      {offline ? <Text style={styles.muted}>History is unavailable offline.</Text> : !historyId ? <Text style={styles.muted}>This device has no history source.</Text> : !client ? <Text style={styles.muted}>History is unavailable without a server connection.</Text> : loading ? <Text style={styles.muted}>Loading history…</Text> : error ? <><Text accessibilityRole="alert" style={styles.error}>{error}</Text><Button title="Retry history" variant="secondary" onPress={() => setRevision((value) => value + 1)} /></> : !metrics.length ? <Text style={styles.muted}>No history is available for this period.</Text> : <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{metrics.map((item) => <Chip key={item.key} label={item.key.replace(/[_-]+/g, ' ')} selected={metric?.key === item.key} onPress={() => setSelectedMetric(item.key)} />)}</ScrollView>
        <Card tone="deep" style={styles.graph}>
          <Text style={styles.title}>{metric.key.replace(/[_-]+/g, ' ')}</Text>
          {line ? <Pressable accessibilityRole="button" accessibilityLabel={`${metric.key} history`} accessibilityHint="Tap the chart to inspect a sample" onLayout={(event) => setChartWidth(event.nativeEvent.layout.width)} onPress={(event) => {
            if (!chartWidth) return;
            const fraction = Math.max(0, Math.min(1, event.nativeEvent.locationX / chartWidth));
            const target = firstTime + (lastTime - firstTime) * fraction;
            const index = series.reduce((best: number, point: { ts: string }, candidate: number) => Math.abs(Date.parse(point.ts) - target) < Math.abs(Date.parse(series[best].ts) - target) ? candidate : best, 0);
            setSelection({ key: selectionKey, index });
          }}><Svg width="100%" height={140} viewBox="0 0 300 120" preserveAspectRatio="none"><Polyline points={line} fill="none" stroke={colors.primaryLight} strokeWidth={2.5} /></Svg></Pressable> : <Text style={styles.muted}>Not enough samples to draw a chart.</Text>}
          {line ? <Text style={styles.muted}>{new Date(firstTime).toLocaleString()} – {new Date(lastTime).toLocaleString()}</Text> : null}
          {selectedPoint ? <Text style={styles.muted}>Selected {displayValue(selectedPoint.value)} · {new Date(selectedPoint.ts).toLocaleString()}</Text> : null}
          <Text style={styles.muted}>{values.length} samples · most recent {series.length ? displayValue(series[series.length - 1].value) : '—'}</Text>
        </Card>
      </>}
      <Button title="Open full history in web app" variant="secondary" disabled={offline || !historyId || Boolean(profile?.demo)} onPress={() => void openWeb()} />
      <Text style={styles.muted}>The web page provides additional chart controls. You may need to sign in there.</Text>
    </View> : <View style={styles.content}>
      <Card tone="deep" style={styles.graph}><Text style={styles.title}>Device information</Text><Text style={styles.muted}>{device.protocol || 'Unknown protocol'} · {device.availability === 'unavailable' ? 'Unavailable' : device.availability === 'configuration-incomplete' ? 'Setup incomplete' : device.availability === 'available' ? 'Available' : 'Status unknown'}</Text><Text style={styles.muted}>{device.raw?.manufacturer || 'Unknown manufacturer'}{device.raw?.model ? ` · ${device.raw.model}` : ''}</Text></Card>
      <DeviceMaintenance device={device} />
      {editing ? <DeviceMetadataEditor key={device.ersId} device={device} onClose={() => setEditing(false)} /> : <Button title="Edit device details" variant="secondary" disabled={offline || !device.ersId || !client} onPress={() => setEditing(true)} />}
      {showPresentation ? <><DevicePresentationSettings device={device} /><Button title="Hide presentation settings" variant="secondary" onPress={() => setShowPresentation(false)} /></> : <Button title="Presentation settings" variant="secondary" onPress={() => setShowPresentation(true)} />}
      <DeviceIdentityActions device={device} />
      <Text style={styles.muted}>The complete web device page is also available.</Text>
      <Button title="Open advanced settings in web app" icon="open-outline" disabled={offline || !historyId || Boolean(profile?.demo)} onPress={() => void openWeb()} />
      <Text style={styles.muted}>A separate web sign-in may be required.</Text>
    </View>}
  </Screen></View></GestureDetector>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  back: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  content: { gap: spacing.lg, marginTop: spacing.xl },
  chips: { gap: spacing.sm },
  graph: { gap: spacing.md },
  title: { color: colors.text, fontSize: 16, fontWeight: '700', textTransform: 'capitalize' },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  error: { color: colors.danger, lineHeight: 20 },
});

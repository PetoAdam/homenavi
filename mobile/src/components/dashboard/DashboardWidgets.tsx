import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Polyline } from 'react-native-svg';

import { CommandError, ControlRow, deviceIcon, statusText, canControl } from '@/components/devices/DeviceComponents';
import { IntegrationWidget } from '@/components/dashboard/IntegrationWidget';
import { MapWidget } from '@/components/dashboard/MapWidget';
import { WeatherWidget } from '@/components/dashboard/WeatherWidget';
import { WidgetSettingsSheet } from '@/components/dashboard/WidgetSettings';
import type { SaveWidgetSettings } from '@/components/dashboard/WidgetSettings';
import { Button, Card, HnSwitch, Icon, IconBubble, IconName, SkeletonBlock } from '@/components/ui/primitives';
import { useAutomationActions } from '@/components/automations/AutomationComponents';
import { useSession } from '@/state/SessionProvider';
import { useHomeData } from '@/state/HomeDataProvider';
import { buildDeviceCommand, buildPowerCommand, deviceControls, formatGroupSummary, formatMetricValue } from '@/shared/core';
import { colors, spacing } from '@/theme/tokens';

const SettingsContext = createContext<SaveWidgetSettings | undefined>(undefined);

function findDevice(devices: any[], id: string) {
  return devices.find((device) => [device.key, device.ersId, device.hdpId, device.raw?.id].includes(id));
}

export function WidgetHeader({ title, subtitle, icon }: { title: string; subtitle?: string; icon: IconName }) {
  return (
    <View style={styles.header}>
      <View style={styles.titleRow}><Icon name={icon} size={17} color={colors.primaryLight} /><Text accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</Text></View>
      {subtitle ? <Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

function DeviceRow({ device }: { device: any }) {
  const { commands, offline, sendDeviceCommand } = useHomeData();
  const command = commands[device.key];
  return (
    <View style={styles.deviceRow}>
      <IconBubble name={deviceIcon(device)} tone={device.power === 'on' ? 'warm' : 'primary'} />
      <View style={styles.flex}>
        <Text numberOfLines={1} style={styles.rowTitle}>{device.name}</Text>
        <Text numberOfLines={1} style={styles.muted}>{statusText(device, command, offline)}{device.roomName ? ` · ${device.roomName}` : ''}</Text>
      </View>
      {device.power !== 'not-supported' ? <HnSwitch label={`${device.name} power`} value={device.power === 'on'} disabled={!canControl(device, command, offline)} busy={command?.status === 'sending' || command?.status === 'queued'} onChange={(next) => void sendDeviceCommand(device, buildPowerCommand(device.raw, next))} /> : null}
    </View>
  );
}

function SingleDevice({ device, settings }: { device: any; settings: any }) {
  const { commands, offline, sendDeviceCommand } = useHomeData();
  const command = commands[device.key];
  const controls = deviceControls(device.raw);
  const selected = Array.isArray(settings?.controls) ? new Set(settings.controls.map((key: unknown) => String(key).toLowerCase())) : null;
  const visibleControls = controls.filter((control: any) => !selected || selected.has(String(control.id).toLowerCase()));
  const power = visibleControls.find((control: any) => control.kind === 'toggle' && ['on', 'power', 'state'].includes(String(control.id).toLowerCase()));
  const disabled = !canControl({ ...device, power: device.power === 'not-supported' ? 'unknown' : device.power }, command, offline);
  const state = device.raw?.state && typeof device.raw.state === 'object' ? device.raw.state : {};
  const capabilities = [...(Array.isArray(device.raw?.capabilities) ? device.raw.capabilities : []), ...(Array.isArray(state.capabilities) ? state.capabilities : [])];
  const fields = Array.isArray(settings?.fields) ? settings.fields.filter((key: unknown): key is string => typeof key === 'string') : [];
  const commit = (control: any, value: any) => void sendDeviceCommand(device, buildDeviceCommand(control, value));
  return (
    <View>
      <View style={styles.deviceRow}>
        <IconBubble name={deviceIcon(device)} tone={device.power === 'on' ? 'warm' : 'primary'} />
        <View style={styles.flex}><Text numberOfLines={1} style={styles.rowTitle}>{device.name}</Text><Text style={styles.muted}>{statusText(device, command, offline)}</Text></View>
        {power ? <HnSwitch label={`${device.name} power`} value={Boolean(power.value)} disabled={disabled} busy={command?.status === 'sending' || command?.status === 'queued'} onChange={(value) => commit(power, value)} /> : null}
      </View>
      <CommandError device={device} command={command} onRetry={() => void sendDeviceCommand(device, command?.payload)} />
      <View style={styles.widgetControls}>{visibleControls.filter((control: any) => control !== power).map((control: any) => (
        <ControlRow key={control.id} device={device} control={control} disabled={disabled} onCommit={commit} />
      ))}</View>
      {fields.map((key: string) => {
        const actualKey = Object.keys(state).find((candidate) => candidate.toLowerCase() === key.toLowerCase()) || key;
        const { valueText, unit } = formatMetricValue(key, state[actualKey], capabilities);
        return <View key={key} style={styles.metricRow}><Text style={styles.muted}>{key.replace(/[_-]+/g, ' ')}</Text><Text style={styles.rowTitle}>{valueText ? `${valueText}${unit ? ` ${unit}` : ''}` : '—'}</Text></View>;
      })}
    </View>
  );
}

function DevicesWidget({ settings, single = false }: { settings: any; single?: boolean }) {
  const { devices, groups } = useHomeData();
  const ids = single ? [settings?.device_id || settings?.ers_device_id || settings?.hdp_device_id].filter(Boolean) : (Array.isArray(settings?.device_ids) ? settings.device_ids : []);
  const selected = ids.map((id: string) => findDevice(devices, id)).filter((device: any, index: number, all: any[]) => device && all.findIndex((other) => other?.key === device.key) === index);
  const groupIds = !single && Array.isArray(settings?.group_ids) ? settings.group_ids : [];
  const selectedGroups = groupIds.map((id: string) => groups.find((group) => group.id === id)).filter((group: any, index: number, all: any[]) => group && all.findIndex((other) => other?.id === group.id) === index);
  const count = selected.length + selectedGroups.length;
  return (
    <View>
      <WidgetHeader title={settings?.title || (single ? selected[0]?.name || 'Device' : 'Quick controls')} subtitle={single ? selected[0]?.roomName : `${count} ${count === 1 ? 'control' : 'controls'}`} icon="bulb-outline" />
      {count ? <>{selected.map((device: any) => single ? <SingleDevice key={`device:${device.key}`} device={device} settings={settings} /> : <DeviceRow key={`device:${device.key}`} device={device} />)}{selectedGroups.map((group: any) => <GroupRow key={`group:${group.id}`} group={group} />)}</> : <Text style={styles.muted}>{single ? 'Choose a device in widget settings.' : 'Choose devices or groups in widget settings.'}</Text>}
    </View>
  );
}

function GroupRow({ group }: { group: any }) {
  const { offline, sendGroupPower } = useHomeData();
  const summary = formatGroupSummary(group);
  return (
    <View style={styles.deviceRow}>
      <View style={styles.flex}><Text style={styles.rowTitle}>{group.name}</Text><Text style={styles.muted}>{summary}</Text></View>
      {group.aggregatePower !== 'not-supported' ? <HnSwitch label={`${group.name}: ${summary}`} value={group.aggregatePower === 'on'} mixed={group.aggregatePower === 'mixed'} disabled={offline || !group.powerSummary.controllable} onChange={(next) => void sendGroupPower(group, next)} /> : null}
    </View>
  );
}

function GroupWidget({ settings }: { settings: any }) {
  const { groups } = useHomeData();
  const id = settings?.group_id || (Array.isArray(settings?.group_ids) ? settings.group_ids[0] : '');
  const group = groups.find((entry) => entry.id === id);
  return (
    <View>
      <WidgetHeader title={settings?.title || 'Group controls'} subtitle={`${group ? 1 : 0} ${group ? 'group' : 'groups'}`} icon="grid-outline" />
      {group ? <GroupRow group={group} /> : <Text style={styles.muted}>Choose a group in widget settings.</Text>}
    </View>
  );
}

function GraphWidget({ settings }: { settings: any }) {
  const { client } = useSession();
  const { devices, offline } = useHomeData();
  const metric = settings?.metric_key || settings?.metric || settings?.field || '';
  const device = findDevice(devices, settings?.device_id || settings?.hdp_device_id || settings?.ers_device_id || '');
  const key = JSON.stringify([device?.hdpId, metric]);
  const [history, setHistory] = useState<{ key: string; points: number[] | null; error: boolean } | null>(null);
  const currentHistory = history?.key === key ? history : null;
  const points = currentHistory?.points ?? null;
  useEffect(() => {
    let active = true;
    if (!client || !device?.hdpId || !metric || offline) return undefined;
    const to = new Date();
    const from = new Date(to.getTime() - 24 * 3600_000);
    const fail = () => {
      if (active) setHistory((previous) => ({ key, points: previous?.key === key ? previous.points : null, error: true }));
    };
    void client.listStatePoints(device.hdpId, { from: from.toISOString(), to: to.toISOString(), limit: 400, order: 'asc' }).then((result: any) => {
      if (!active) return;
      if (!result.success) { fail(); return; }
      const values = (Array.isArray(result.data?.points) ? result.data.points : []).map((point: any) => {
        let payload = point?.payload;
        if (typeof payload === 'string') { try { payload = JSON.parse(payload); } catch { payload = {}; } }
        const state = payload?.state && typeof payload.state === 'object' ? payload.state : payload;
        const value = state?.[metric];
        return value === null || value === undefined || value === '' ? NaN : Number(value);
      }).filter(Number.isFinite);
      setHistory({ key, points: values, error: false });
    }).catch(fail);
    return () => { active = false; };
  }, [client, device?.hdpId, key, metric, offline]);
  const configured = Boolean(client && device?.hdpId && metric);
  const latest = formatMetricValue(metric, device?.raw?.state?.[metric], device?.raw?.capabilities);
  const path = useMemo(() => {
    if (!points || points.length < 2) return '';
    const min = Math.min(...points);
    const max = Math.max(...points);
    const span = max - min || 1;
    return points.map((value, index) => `${(index / (points.length - 1)) * 300},${70 - ((value - min) / span) * 60}`).join(' ');
  }, [points]);
  return (
    <View>
      <WidgetHeader title={device ? `${device.name}` : 'Device graph'} subtitle="Last 24 hours" icon="analytics-outline" />
      <Text style={styles.graphValue}>{latest.valueText || '—'}<Text style={styles.unit}>{latest.unit ? ` ${latest.unit}` : ''}</Text></Text>
      <Text style={styles.small}>{metric.replace(/[_-]+/g, ' ')}</Text>
      {!configured ? <Text style={styles.muted}>Choose a device and metric in widget settings.</Text> : offline ? <Text style={styles.muted}>{points?.length ? 'Offline · showing last known history.' : 'History is unavailable offline.'}</Text> : currentHistory?.error ? <Text accessibilityRole="alert" style={styles.muted}>{points?.length ? 'History could not be refreshed. Showing last known history.' : 'History could not be loaded.'}</Text> : null}
      {configured && !offline && !currentHistory ? <SkeletonBlock height={75} /> : path ? (
        <Svg accessibilityLabel={`${metric} history for the last 24 hours`} width="100%" height={80} viewBox="0 0 300 80" preserveAspectRatio="none">
          <Path d="M0 16H300 M0 40H300 M0 64H300" stroke="rgba(255,255,255,0.08)" />
          <Polyline points={path} fill="none" stroke={colors.primaryLight} strokeWidth={2.5} />
        </Svg>
      ) : configured && !offline && !currentHistory?.error && points ? <Text style={styles.muted}>{points.length ? 'Not enough history to draw a graph yet.' : 'No history is available for this metric yet.'}</Text> : null}
    </View>
  );
}

function AutomationWidget({ settings }: { settings: any }) {
  const { automations, offline, automationRuns } = useHomeData();
  const actions = useAutomationActions();
  const automation = automations.find((item) => item.id === settings?.workflow_id);
  return (
    <View>
      <WidgetHeader title={settings?.title || 'Automation'} subtitle="Manual trigger" icon="flash-outline" />
      {automation ? (
        <View style={styles.deviceRow}>
          <View style={styles.flex}><Text style={styles.rowTitle}>{automation.name}</Text><Text style={styles.muted}>{automation.canRunManually ? 'Ready to run' : automation.enabled ? 'No manual trigger' : 'Disabled'}</Text></View>
          <Button title="Run" icon="play" variant="secondary" disabled={offline || !automation.canRunManually} loading={['queued', 'running'].includes(automationRuns[automation.id])} onPress={() => void actions.run(automation)} />
        </View>
      ) : <Text style={styles.muted}>Choose an automation in widget settings.</Text>}
    </View>
  );
}

export function DashboardWidget({ item, editing, onSaveSettings }: { item: any; editing: boolean; onSaveSettings?: SaveWidgetSettings }) {
  const contextSave = useContext(SettingsContext);
  const { offline, widgetCatalog } = useHomeData();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const supported = ['homenavi.weather', 'homenavi.device', 'homenavi.device.multi', 'homenavi.device.graph', 'homenavi.group.controls', 'homenavi.map', 'homenavi.automation.manual_trigger'].includes(item.widgetType);
  const widgetName: Record<string, string> = {
    'homenavi.weather': 'Weather', 'homenavi.device': 'Device', 'homenavi.device.multi': 'Quick controls',
    'homenavi.device.graph': 'Device graph', 'homenavi.group.controls': 'Group controls',
    'homenavi.map': 'Home map', 'homenavi.automation.manual_trigger': 'Automation',
  };
  const openSettings = () => { if (!editing && !offline) setSettingsOpen(true); };
  let body;
  switch (item.widgetType) {
  case 'homenavi.weather': body = <WeatherWidget settings={item.settings || {}} />; break;
  case 'homenavi.device': body = <DevicesWidget settings={item.settings} single />; break;
  case 'homenavi.device.multi': body = <DevicesWidget settings={item.settings} />; break;
  case 'homenavi.group.controls': body = <GroupWidget settings={item.settings} />; break;
  case 'homenavi.device.graph': body = <GraphWidget settings={item.settings} />; break;
  case 'homenavi.map': body = <MapWidget settings={item.settings || {}} />; break;
  case 'homenavi.automation.manual_trigger': body = <AutomationWidget settings={item.settings} />; break;
  default: {
    const meta = widgetCatalog.find((entry) => entry.id === item.widgetType);
    body = meta?.source === 'integration' ? <IntegrationWidget name={meta.display_name || 'Integration widget'} /> : <View><WidgetHeader title="Widget" icon="extension-puzzle-outline" /><Text style={styles.muted}>This widget is available in the HomeNavi web app.</Text></View>;
  }
  }
  return (
    <>
      <View pointerEvents={editing ? 'none' : 'auto'} importantForAccessibility={editing ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={editing} style={[styles.widget, editing && styles.editing]}>
        {body}
        {supported && !editing ? <Pressable accessibilityRole="button" accessibilityLabel={`${item.settings?.title || widgetName[item.widgetType]} settings`} accessibilityState={{ disabled: offline }} disabled={offline} onPress={openSettings} style={({ pressed }) => [styles.settingsButton, offline && styles.settingsDisabled, pressed && styles.settingsPressed]}><Icon name="settings-outline" size={19} color={colors.primaryLight} /></Pressable> : null}
      </View>
      <WidgetSettingsSheet visible={settingsOpen && !editing} onClose={() => setSettingsOpen(false)} instanceId={item.instanceId} widgetType={item.widgetType} settings={item.settings || {}} onSaveSettings={onSaveSettings || contextSave} />
    </>
  );
}

export function WidgetFrame({ children, weather, onSaveSettings }: { children: React.ReactNode; weather?: boolean; onSaveSettings?: SaveWidgetSettings }) {
  return <SettingsContext.Provider value={onSaveSettings}><Card style={[styles.frame, weather && styles.weather]}>{children}</Card></SettingsContext.Provider>;
}

export function Pressed({ onPress, label, children }: { onPress: () => void; label: string; children: React.ReactNode }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>{children}</Pressable>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  frame: { flex: 1, marginBottom: 0 },
  weather: { backgroundColor: '#363d40' },
  widget: { position: 'relative' },
  editing: { opacity: 0.72 },
  settingsButton: { position: 'absolute', right: 0, top: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  settingsDisabled: { opacity: 0.4 },
  settingsPressed: { opacity: 0.6 },
  header: { minHeight: 44, paddingRight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.sm },
  titleRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { color: colors.text, fontSize: 15, fontWeight: '800', flexShrink: 1 },
  subtitle: { color: '#d1dce0', fontSize: 13 },
  muted: { color: '#d1dce0', fontSize: 13, lineHeight: 18 },
  small: { color: '#d1dce0', fontSize: 12 },
  unit: { color: '#c0cfc4', fontSize: 14, letterSpacing: 0, fontWeight: '600' },
  deviceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 58, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.07)' },
  widgetControls: { gap: spacing.md },
  metricRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm, minHeight: 44, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.07)' },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  graphValue: { color: colors.text, fontSize: 28, fontWeight: '800', letterSpacing: -1, marginVertical: spacing.sm },
});

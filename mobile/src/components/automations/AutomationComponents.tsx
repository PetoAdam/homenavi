import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { WorkflowView } from '@/components/automations/WorkflowView';
import { Button, Card, HnSwitch, IconBubble } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { formatFreshness } from '@/shared/core';
import { colors, spacing } from '@/theme/tokens';

function runLabel(automation: any, liveStatus?: string, offline = false) {
  if (liveStatus === 'queued') return 'Run queued';
  if (liveStatus === 'running') return 'Running…';
  if (liveStatus === 'failed' || liveStatus === 'error') return 'Last run failed';
  const run = automation.latestRun;
  if (!run) return offline ? 'Run history unavailable offline' : automation.hasManualTrigger ? 'Not run yet' : 'No manual trigger';
  const status = String(run.status || '').toLowerCase();
  const time = formatFreshness(run.finishedAt || run.startedAt).replace('Updated', 'Ran');
  return status === 'failed' || status === 'error' ? `Failed · ${time.replace('Ran ', '')}` : time;
}

export function useAutomationActions() {
  const { setAutomationEnabled, runAutomation } = useHomeData();
  const toast = useToast();
  return {
    toggle: async (automation: any, enabled: boolean) => {
      const ok = await setAutomationEnabled(automation, enabled);
      toast(ok ? `${automation.name} ${enabled ? 'enabled' : 'disabled'}` : 'Automation could not be updated.', ok ? 'success' : 'error');
    },
    run: async (automation: any) => {
      toast(`${automation.name} queued`, 'info');
      const ok = await runAutomation(automation);
      toast(ok ? `${automation.name} finished` : `${automation.name} failed`, ok ? 'success' : 'error');
    },
  };
}

export function AutomationCard({ automation, onOpen }: { automation: any; onOpen: () => void }) {
  const { offline, automationRuns } = useHomeData();
  const actions = useAutomationActions();
  const busy = ['queued', 'running'].includes(automationRuns[automation.id]);
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityHint="Opens automation details" onPress={onOpen} style={({ pressed }) => [styles.identity, pressed && styles.pressed]}>
          <IconBubble name="flash-outline" tone="warm" />
          <View style={styles.flex}>
            <Text numberOfLines={1} style={styles.name}>{automation.name}</Text>
            <Text numberOfLines={1} style={styles.meta}>{automation.triggerSummaries.join(' · ') || 'No trigger'}</Text>
          </View>
        </Pressable>
        <HnSwitch label={`${automation.name} enabled`} value={automation.enabled} disabled={offline} onChange={(next) => void actions.toggle(automation, next)} />
      </View>
      <View style={styles.foot}>
        <Text style={[styles.meta, styles.flex]}>{runLabel(automation, automationRuns[automation.id], offline)}</Text>
        <Button title="Run now" icon="play" variant="secondary" disabled={offline || !automation.canRunManually} loading={busy} onPress={() => void actions.run(automation)} accessibilityHint={automation.canRunManually ? undefined : 'Requires an enabled automation with a manual trigger'} />
      </View>
    </Card>
  );
}

export function AutomationSheet({ automation, onClose }: { automation: any | null; onClose: () => void }) {
  const { offline, automationRuns, devices, groups, tags, refresh } = useHomeData();
  const { client } = useSession();
  const actions = useAutomationActions();
  const [workflowVisible, setWorkflowVisible] = useState(false);
  const deviceNames = useMemo(() => {
    const names = new Map<string, string>();
    devices.forEach((device) => {
      [device.key, device.ersId, device.hdpId, ...(device.raw?.hdpIds || [])].forEach((id) => {
        if (typeof id === 'string' && id) names.set(id, device.name);
      });
    });
    return names;
  }, [devices]);
  if (!automation) return null;
  return (
    <Sheet visible={Boolean(automation)} title={automation.name} subtitle={runLabel(automation, automationRuns[automation.id], offline)} onClose={onClose}>
      <Card tone="deep" style={styles.section}>
        <View style={styles.row}>
          <View style={styles.flex}><Text style={styles.name}>Enabled</Text><Text style={styles.meta}>{automation.enabled ? 'On' : 'Off'}</Text></View>
          <HnSwitch label={`${automation.name} enabled`} value={automation.enabled} disabled={offline} onChange={(next) => void actions.toggle(automation, next)} />
        </View>
      </Card>
      <Card tone="deep" style={styles.section}>
        <Text style={styles.name}>Triggers</Text>
        {automation.triggerSummaries.length ? automation.triggerSummaries.map((item: string, index: number) => <Text key={`${item}-${index}`} style={styles.listItem}>• {item}</Text>) : <Text style={styles.meta}>No trigger configured.</Text>}
        <Text style={[styles.name, styles.spaced]}>Actions</Text>
        {automation.actionSummaries.length ? automation.actionSummaries.map((item: string, index: number) => <Text key={`${item}-${index}`} style={styles.listItem}>{index + 1}. {item}</Text>) : <Text style={styles.meta}>No actions configured.</Text>}
      </Card>
      {!automation.canRunManually ? <Text style={styles.meta}>{automation.enabled ? 'This automation has no manual trigger.' : 'Enable this automation to run it manually.'}</Text> : null}
      <Button title="Run now" icon="play" disabled={offline || !automation.canRunManually} loading={['queued', 'running'].includes(automationRuns[automation.id])} onPress={() => void actions.run(automation)} />
      <Button title={offline ? 'Workflow unavailable offline' : 'View workflow'} icon="git-network-outline" variant="secondary" disabled={offline} onPress={() => setWorkflowVisible(true)} />
      <WorkflowView name={automation.name} definition={automation.raw?.definition} visible={workflowVisible} onClose={() => setWorkflowVisible(false)} deviceNames={deviceNames} deviceOptions={devices.map((device) => ({ id: device.raw?.device_id || device.raw?.external_id || device.raw?.id || '', name: device.name, raw: device.raw })).filter((device) => device.id)} groupOptions={groups.filter((group) => group.raw?.slug).map((group) => ({ id: group.raw.slug, name: group.name, members: group.memberDevices.map((device: any) => device.raw) }))} tagOptions={(tags || []).filter((tag) => tag.slug && tag.id).map((tag) => ({ id: tag.slug, name: tag.name || tag.slug, members: devices.filter((device) => device.tags.some((item: any) => item.id === tag.id)).map((device) => device.raw) }))} workflowId={automation.id} client={!offline ? client ?? undefined : undefined} onSaved={() => { void refresh(); }} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  card: { marginBottom: spacing.md, gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  identity: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  meta: { color: '#d1dce0', fontSize: 13, marginTop: 3, lineHeight: 18 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)' },
  section: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  listItem: { color: colors.text, fontSize: 14, lineHeight: 22 },
  spaced: { marginTop: spacing.md },
});

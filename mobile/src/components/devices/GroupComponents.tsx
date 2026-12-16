import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { canControl, ControlRow, deviceIcon, statusText } from '@/components/devices/DeviceComponents';
import { Button, Card, HnSwitch, Icon, IconBubble } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { useHomeData } from '@/state/HomeDataProvider';
import { buildDeviceCommand, buildPowerCommand, formatFreshness, formatGroupSummary, isSharedControlValueValid, toMobileControl } from '@/shared/core';
import { colors, radii, spacing } from '@/theme/tokens';

function useGroupPower(group: any) {
  const { sendGroupPower, offline } = useHomeData();
  const toast = useToast();
  return async (on: boolean) => {
    if (offline) return;
    const result = await sendGroupPower(group, on);
    if (!result.ok && !result.failed) toast('No members can be controlled right now.', 'info');
    else if (result.failed) toast(`${result.ok} updated, ${result.failed} failed or not confirmed`, 'error');
    else toast(`${group.name} turned ${on ? 'on' : 'off'}`, 'success');
  };
}

export function GroupCard({ group, onOpen }: { group: any; onOpen: () => void }) {
  const { offline } = useHomeData();
  const setPower = useGroupPower(group);
  const controllable = group.aggregatePower !== 'not-supported' && group.powerSummary.controllable > 0 && !offline;
  return (
    <Card style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${group.name}, ${formatGroupSummary(group)}`} accessibilityHint="Opens group controls" onPress={onOpen} style={({ pressed }) => [styles.press, pressed && styles.pressed]}>
        <View style={styles.row}>
          <IconBubble name="grid-outline" tone={group.aggregatePower === 'on' || group.aggregatePower === 'mixed' ? 'warm' : 'primary'} />
          <View style={styles.flex}>
            <Text numberOfLines={1} style={styles.name}>{group.name}</Text>
            <Text numberOfLines={1} style={styles.meta}>{formatGroupSummary(group)}{group.rooms.length ? ` · ${group.rooms.join(', ')}` : ''}</Text>
          </View>
        </View>
        <View style={styles.pills}>{group.memberDevices.slice(0, 4).map((device: any) => <Text key={device.key} numberOfLines={1} style={styles.pill}>{device.name}</Text>)}</View>
      </Pressable>
      {group.aggregatePower !== 'not-supported' ? (
        <View style={styles.switch}><HnSwitch label={`${group.name}: ${formatGroupSummary(group)}`} value={group.aggregatePower === 'on'} mixed={group.aggregatePower === 'mixed'} disabled={!controllable} onChange={(next) => void setPower(next)} /></View>
      ) : null}
    </Card>
  );
}

export function GroupSheet({ group, onClose }: { group: any | null; onClose: () => void }) {
  const { commands, offline, sendDeviceCommand } = useHomeData();
  const setPower = useGroupPower(group);
  const [pendingGroups, setPendingGroups] = useState<Set<string>>(() => new Set());
  const pendingRef = useRef(new Set<string>());
  const [message, setMessage] = useState<{ groupId: string; text: string; error: boolean } | null>(null);
  if (!group) return null;
  const available = group.powerSummary.controllable;
  const memberBusy = group.memberDevices.some((device: any) => ['sending', 'queued'].includes(commands[device.key]?.status));
  const busy = pendingGroups.has(group.id) || memberBusy;
  const primaryId = group.aggregatePower !== 'not-supported' ? String(group.quickControl?.toggleInput?.id || '').toLowerCase() : '';
  const controls = (group.sharedControls?.inputs || [])
    .map((input: any) => toMobileControl(input, group.sharedControls.values?.[input.id]))
    .filter((control: any) => !primaryId || control.id.toLowerCase() !== primaryId);
  async function sendShared(control: any, value: any) {
    if (offline || busy || pendingRef.current.has(group.id)) {
      setMessage({ groupId: group.id, text: offline ? 'Shared controls are unavailable offline.' : 'Wait for the current command to finish.', error: true });
      return;
    }
    if (!isSharedControlValueValid(control.raw, value)) {
      setMessage({ groupId: group.id, text: `Choose a valid shared value for ${control.label}.`, error: true });
      return;
    }
    const payload = buildDeviceCommand(control, value);
    if (!payload) {
      setMessage({ groupId: group.id, text: `Could not build a command for ${control.label}.`, error: true });
      return;
    }
    const targets = group.memberDevices.filter((device: any) => device.availability !== 'unavailable');
    const skipped = group.memberDevices.length - targets.length;
    if (!targets.length) {
      setMessage({ groupId: group.id, text: 'No group members are available.', error: true });
      return;
    }
    pendingRef.current.add(group.id);
    setPendingGroups((current) => new Set(current).add(group.id));
    setMessage(null);
    try {
      const results = await Promise.allSettled(targets.map((device: any) => sendDeviceCommand(device, payload)));
      const confirmed = results.filter((result) => result.status === 'fulfilled' && result.value).length;
      const failed = results.length - confirmed;
      const text = `${confirmed} confirmed${failed ? ` · ${failed} failed or unconfirmed` : ''}${skipped ? ` · ${skipped} unavailable` : ''}.`;
      setMessage({ groupId: group.id, text, error: failed > 0 });
    } finally {
      pendingRef.current.delete(group.id);
      setPendingGroups((current) => { const next = new Set(current); next.delete(group.id); return next; });
    }
  }
  return (
    <Sheet visible={Boolean(group)} title={group.name} subtitle={formatGroupSummary(group)} onClose={onClose}>
      {group.aggregatePower !== 'not-supported' ? (
        <Card tone="deep" style={styles.groupControl}>
          <Text style={styles.label}>All devices</Text>
          <Text style={styles.hint}>{group.powerSummary.unavailable ? `${group.powerSummary.unavailable} unavailable ${group.powerSummary.unavailable === 1 ? 'device is' : 'devices are'} skipped.` : `${available} ${available === 1 ? 'device' : 'devices'} can be controlled.`}</Text>
          <View style={styles.actions}>
            <View style={styles.flex}><Button title="All on" icon="sunny-outline" variant="secondary" disabled={offline || !available || busy} onPress={() => void setPower(true)} /></View>
            <View style={styles.flex}><Button title="All off" icon="moon-outline" variant="secondary" disabled={offline || !available || busy} onPress={() => void setPower(false)} /></View>
          </View>
        </Card>
      ) : <Text style={styles.hint}>These devices do not share a power control.</Text>}
      {controls.length ? <Card tone="deep" style={styles.groupControl}>
        <Text style={styles.label}>Shared controls</Text>
        <Text style={styles.hint}>Controls common to every member. Unavailable devices are skipped.</Text>
        {controls.map((control: any) => <ControlRow key={control.id} device={group} control={control} disabled={offline || busy} onCommit={(item, value) => void sendShared(item, value)} />)}
        {pendingGroups.has(group.id) ? <Text style={styles.hint}>Waiting for device confirmations…</Text> : null}
        {message && message.groupId === group.id ? <Text accessibilityRole={message.error ? 'alert' : undefined} style={message.error ? styles.error : styles.hint}>{message.text}</Text> : null}
      </Card> : null}
      <Text accessibilityRole="header" style={styles.label}>Devices</Text>
      {group.memberDevices.map((device: any) => {
        const command = commands[device.key];
        return (
          <View key={device.key} style={styles.member}>
            <Icon name={deviceIcon(device)} color={colors.primaryLight} />
            <View style={styles.flex}>
              <Text style={styles.name}>{device.name}</Text>
              <Text style={styles.meta}>{statusText(device, command, offline)}</Text>
            </View>
            {device.power !== 'not-supported' ? <HnSwitch label={`${device.name} power`} value={device.power === 'on'} disabled={!canControl(device, command, offline)} busy={command?.status === 'sending' || command?.status === 'queued'} onChange={(next) => void sendDeviceCommand(device, buildPowerCommand(device.raw, next))} /> : null}
          </View>
        );
      })}
      <Text style={styles.hint}>{formatFreshness(group.memberDevices[0]?.stateUpdatedAt)}</Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  card: { padding: 0, marginBottom: spacing.md },
  press: { padding: 14, paddingRight: 76 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  meta: { color: '#d1dce0', fontSize: 13, marginTop: 3 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.md, marginRight: -60 },
  pill: { color: colors.text, backgroundColor: colors.surfaceRaised, borderRadius: radii.sm, overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 6, fontSize: 12, maxWidth: 160 },
  switch: { position: 'absolute', top: 12, right: 12 },
  groupControl: { gap: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  label: { color: colors.text, fontSize: 16, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  error: { color: colors.danger, fontSize: 13, lineHeight: 19 },
  member: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 62, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.1)' },
});

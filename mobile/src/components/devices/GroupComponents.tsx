import { Pressable, StyleSheet, Text, View } from 'react-native';

import { canControl, deviceIcon, statusText } from '@/components/devices/DeviceComponents';
import { Button, Card, HnSwitch, Icon, IconBubble } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { useHomeData } from '@/state/HomeDataProvider';
import { buildPowerCommand, formatFreshness, formatGroupSummary } from '@/shared/core';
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
  if (!group) return null;
  const available = group.powerSummary.controllable;
  return (
    <Sheet visible={Boolean(group)} title={group.name} subtitle={formatGroupSummary(group)} onClose={onClose}>
      {group.aggregatePower !== 'not-supported' ? (
        <Card tone="deep" style={styles.groupControl}>
          <Text style={styles.label}>All devices</Text>
          <Text style={styles.hint}>{group.powerSummary.unavailable ? `${group.powerSummary.unavailable} unavailable ${group.powerSummary.unavailable === 1 ? 'device is' : 'devices are'} skipped.` : `${available} ${available === 1 ? 'device' : 'devices'} can be controlled.`}</Text>
          <View style={styles.actions}>
            <View style={styles.flex}><Button title="All on" icon="sunny-outline" variant="secondary" disabled={offline || !available} onPress={() => void setPower(true)} /></View>
            <View style={styles.flex}><Button title="All off" icon="moon-outline" variant="secondary" disabled={offline || !available} onPress={() => void setPower(false)} /></View>
          </View>
        </Card>
      ) : <Text style={styles.hint}>These devices do not share a power control.</Text>}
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
  member: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 62, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.1)' },
});

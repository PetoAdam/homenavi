import Slider from '@react-native-community/slider';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card, Chip, HnSwitch, Icon, IconBubble, IconName } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { CommandState, useHomeData } from '@/state/HomeDataProvider';
import { buildDeviceCommand, buildPowerCommand, deviceControls, formatFreshness } from '@/shared/core';
import { colors, radii, spacing } from '@/theme/tokens';

export function deviceIcon(device: any): IconName {
  const text = `${device?.icon || ''} ${device?.type || ''} ${device?.raw?.description || ''}`.toLowerCase();
  if (/(bulb|light|lamp)/.test(text)) return 'bulb-outline';
  if (/(plug|socket|outlet|power)/.test(text)) return 'power-outline';
  if (/(music|speaker|media)/.test(text)) return 'musical-notes-outline';
  if (/(thermo|climate|temperature|sensor)/.test(text)) return 'thermometer-outline';
  if (/(door|contact)/.test(text)) return 'enter-outline';
  return 'hardware-chip-outline';
}

export function statusText(device: any, command: CommandState | undefined, offline: boolean) {
  if (device.availability === 'unavailable') return 'Unavailable';
  if (device.availability === 'configuration-incomplete') return 'Setup incomplete';
  if (offline) return 'Offline · last known';
  if (command?.status === 'sending' || command?.status === 'queued') return 'Updating…';
  if (command?.status === 'failed') return 'Update failed';
  if (command?.status === 'timed-out') return 'Not confirmed';
  if (device.power === 'on') return 'On';
  if (device.power === 'off') return 'Off';
  return device.power === 'unknown' ? 'State unknown' : 'Available';
}

export function canControl(device: any, command: CommandState | undefined, offline: boolean) {
  return !offline && device.availability !== 'unavailable' && device.power !== 'not-supported' && command?.status !== 'sending' && command?.status !== 'queued';
}

export function CommandError({ device, command, onRetry }: { device: any; command?: CommandState; onRetry: () => void }) {
  if (command?.status !== 'failed' && command?.status !== 'timed-out') return null;
  return (
    <View accessibilityRole="alert" style={styles.error}>
      <Icon name="alert-circle-outline" size={18} color={colors.danger} />
      <View style={styles.flex}>
        <Text style={styles.errorTitle}>{command.status === 'failed' ? 'Command failed' : 'Not confirmed yet'}</Text>
        <Text style={styles.errorText}>{command.status === 'failed' ? `${command.error || 'The device did not accept the command.'} The last confirmed state has not changed.` : 'The device has not reported the new state. Check it before trying again.'}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Try ${device.name} command again`} onPress={onRetry} hitSlop={8} style={styles.retry}>
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </View>
  );
}

export function DeviceCard({ device, onOpen }: { device: any; onOpen: () => void }) {
  const { commands, offline, sendDeviceCommand } = useHomeData();
  const command = commands[device.key];
  const toast = useToast();
  const sendPower = async (next: boolean) => {
    const ok = await sendDeviceCommand(device, buildPowerCommand(device.raw, next));
    if (ok) toast(`${device.name} turned ${next ? 'on' : 'off'}`, 'success');
  };
  return (
    <Card style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${device.name}, ${statusText(device, command, offline)}, ${device.roomName || 'No room'}`} accessibilityHint="Opens device controls" onPress={onOpen} style={({ pressed }) => [styles.cardPress, pressed && styles.pressed]}>
        <View style={styles.identity}>
          <IconBubble name={deviceIcon(device)} tone={device.power === 'on' ? 'warm' : 'primary'} />
          <View style={styles.flex}>
            <Text numberOfLines={1} style={styles.name}>{device.name}</Text>
            <Text numberOfLines={1} style={styles.meta}>{statusText(device, command, offline)}{device.roomName ? ` · ${device.roomName}` : ''}</Text>
          </View>
        </View>
        {device.favoriteFields.length ? (
          <View style={styles.favorites}>
            {device.favoriteFields.slice(0, 2).map((field: any) => (
              <View key={field.key} style={styles.favorite}>
                <Text numberOfLines={1} style={styles.favoriteLabel}>{field.label}</Text>
                <Text numberOfLines={1} style={styles.favoriteValue}>{device.availability === 'unavailable' ? '—' : `${field.displayValue}${field.unit ? ` ${field.unit}` : ''}`}</Text>
              </View>
            ))}
            <Icon name="chevron-forward" size={18} color={colors.primaryLight} />
          </View>
        ) : null}
      </Pressable>
      {device.power !== 'not-supported' ? (
        <View style={styles.cardSwitch}>
          <HnSwitch label={`${device.name} power`} value={device.power === 'on'} disabled={!canControl(device, command, offline)} busy={command?.status === 'sending' || command?.status === 'queued'} onChange={sendPower} />
        </View>
      ) : null}
      <CommandError device={device} command={command} onRetry={() => void sendDeviceCommand(device, command?.payload)} />
    </Card>
  );
}

function ControlRow({ device, control, disabled, onCommit }: { device: any; control: any; disabled: boolean; onCommit: (control: any, value: any) => void }) {
  const [draft, setDraft] = useState<number | null>(null);
  if (control.kind === 'toggle') {
    return (
      <View style={styles.controlRow}>
        <View style={styles.flex}><Text style={styles.controlLabel}>{control.label}</Text><Text style={styles.controlValue}>{control.value ? 'On' : 'Off'}</Text></View>
        <HnSwitch label={`${device.name} ${control.label}`} value={Boolean(control.value)} disabled={disabled} onChange={(next) => onCommit(control, next)} />
      </View>
    );
  }
  if ((control.kind === 'slider' || control.kind === 'number') && Number.isFinite(control.min) && Number.isFinite(control.max)) {
    const step = control.step || 1;
    const current = draft ?? control.value;
    const numeric = Number.isFinite(Number(current)) && current !== '' ? Number(current) : control.min;
    return (
      <View style={styles.controlBlock}>
        <View style={styles.controlRow}>
          <Text style={styles.controlLabel}>{control.label}</Text>
          <Text style={styles.controlValue}>{numeric}{control.unit ? ` ${control.unit}` : ''}</Text>
        </View>
        <View style={styles.sliderRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Decrease ${control.label}`} disabled={disabled || numeric <= control.min} onPress={() => onCommit(control, Math.max(control.min, numeric - step))} style={styles.stepButton}><Icon name="remove" /></Pressable>
          <Slider
            accessibilityLabel={control.label}
            style={styles.slider}
            minimumValue={control.min}
            maximumValue={control.max}
            step={step}
            value={numeric}
            disabled={disabled}
            minimumTrackTintColor={colors.primary}
            maximumTrackTintColor="rgba(255,255,255,0.22)"
            thumbTintColor="#ffffff"
            onValueChange={setDraft}
            onSlidingComplete={(value) => { setDraft(null); onCommit(control, value); }}
          />
          <Pressable accessibilityRole="button" accessibilityLabel={`Increase ${control.label}`} disabled={disabled || numeric >= control.max} onPress={() => onCommit(control, Math.min(control.max, numeric + step))} style={styles.stepButton}><Icon name="add" /></Pressable>
        </View>
      </View>
    );
  }
  if (control.kind === 'select' && control.options.length) {
    return (
      <View style={styles.controlBlock}>
        <Text style={styles.controlLabel}>{control.label}</Text>
        <View style={styles.options}>{control.options.map((option: any) => <Chip key={option.value} label={option.label} selected={String(control.value) === option.value} onPress={() => !disabled && onCommit(control, option.value)} />)}</View>
      </View>
    );
  }
  if (control.kind === 'color') {
    const swatches = ['#FFFFFF', '#FFD59A', '#FF8A65', '#7CC6FE', '#B39DDB', '#8BE9A8'];
    return (
      <View style={styles.controlBlock}>
        <Text style={styles.controlLabel}>{control.label}</Text>
        <View style={styles.options}>{swatches.map((swatch) => <Pressable key={swatch} accessibilityRole="button" accessibilityLabel={`Set color ${swatch}`} accessibilityState={{ selected: String(control.value).toUpperCase() === swatch, disabled }} disabled={disabled} onPress={() => onCommit(control, swatch)} style={[styles.swatch, { backgroundColor: swatch }, String(control.value).toUpperCase() === swatch && styles.swatchSelected]} />)}</View>
      </View>
    );
  }
  if (['number', 'slider', 'text', 'textarea'].includes(control.kind)) {
    return <TextControl control={control} disabled={disabled} onCommit={onCommit} />;
  }
  return <View style={styles.controlBlock}><Text style={styles.controlLabel}>{control.label}</Text><Text style={styles.hint}>This control is not available in the mobile app yet.</Text></View>;
}

function TextControl({ control, disabled, onCommit }: { control: any; disabled: boolean; onCommit: (control: any, value: any) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const numeric = control.kind === 'number' || control.kind === 'slider';
  const value = draft ?? String(control.value ?? '');
  const save = () => {
    const number = Number(value);
    if (numeric && (!value.trim() || !Number.isFinite(number) || (Number.isFinite(control.min) && number < control.min) || (Number.isFinite(control.max) && number > control.max))) {
      setError('Enter a valid value within the allowed range.');
      return;
    }
    setError('');
    onCommit(control, numeric ? number : value);
    setDraft(null);
  };
  return (
    <View style={styles.controlBlock}>
      <Text style={styles.controlLabel}>{control.label}{control.unit ? ` (${control.unit})` : ''}</Text>
      <View style={styles.sliderRow}>
        <TextInput accessibilityLabel={control.label} editable={!disabled} value={value} onChangeText={(text) => { setDraft(text); setError(''); }} keyboardType={numeric ? 'numbers-and-punctuation' : 'default'} multiline={control.kind === 'textarea'} style={styles.textInput} />
        <Pressable accessibilityRole="button" accessibilityLabel={`Set ${control.label}`} disabled={disabled} onPress={save} style={[styles.stepButton, disabled && styles.disabledControl]}><Icon name="checkmark" size={18} /></Pressable>
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.controlError}>{error}</Text> : null}
    </View>
  );
}

export function DeviceSheet({ device, onClose }: { device: any | null; onClose: () => void }) {
  const { commands, offline, sendDeviceCommand } = useHomeData();
  if (!device) return null;
  const command = commands[device.key];
  const controls = deviceControls(device.raw);
  const disabled = !canControl({ ...device, power: device.power === 'not-supported' ? 'unknown' : device.power }, command, offline);
  const commit = (control: any, value: any) => void sendDeviceCommand(device, buildDeviceCommand(control, value));
  const state = device.raw?.state && typeof device.raw.state === 'object' ? device.raw.state : {};
  const readOnly = Object.entries(state).filter(([key, value]) => !controls.some((control: any) => [control.id, control.raw?.property].includes(key)) && ['string', 'number', 'boolean'].includes(typeof value));
  return (
    <Sheet visible={Boolean(device)} title={device.name} subtitle={`${device.roomName || 'No room'} · ${statusText(device, command, offline)}`} onClose={onClose}>
      <CommandError device={device} command={command} onRetry={() => void sendDeviceCommand(device, command?.payload)} />
      {controls.length ? (
        <Card tone="deep" style={styles.controls}>
          {controls.map((control: any) => <ControlRow key={control.id} device={device} control={control} disabled={disabled || (control.kind !== 'toggle' && device.power === 'off' && /bright|color|temp/.test(control.id))} onCommit={commit} />)}
          {device.power === 'off' && controls.some((control: any) => /bright|color|temp/.test(control.id)) ? <Text style={styles.hint}>Turn on this device to adjust it.</Text> : null}
        </Card>
      ) : <Text style={styles.hint}>This device has no controls you can change.</Text>}
      {readOnly.length ? (
        <Card tone="deep" style={styles.controls}>
          <Text style={styles.sectionTitle}>Current state</Text>
          {readOnly.map(([key, value]) => <View key={key} style={styles.controlRow}><Text style={styles.metaLabel}>{key.replace(/[_-]+/g, ' ')}</Text><Text style={styles.controlValue}>{String(value)}</Text></View>)}
        </Card>
      ) : null}
      <Text style={styles.hint}>{formatFreshness(device.stateUpdatedAt || device.lastSeenAt)}{device.protocol ? ` · ${device.protocol}` : ''}</Text>
      {offline ? <Button title="Controls are unavailable offline" variant="secondary" disabled onPress={() => {}} /> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  card: { padding: 0, marginBottom: spacing.md },
  cardPress: { padding: 14, paddingRight: 76 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 40 },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  meta: { color: '#d1dce0', fontSize: 13, marginTop: 3 },
  favorites: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)', marginRight: -60 },
  favorite: { flex: 1, minWidth: 0 },
  favoriteLabel: { color: '#d3dfe2', fontSize: 12 },
  favoriteValue: { color: '#f0f7f4', fontSize: 15, fontWeight: '700', marginTop: 2 },
  cardSwitch: { position: 'absolute', top: 12, right: 12 },
  error: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', margin: 12, marginTop: 0, padding: 12, borderRadius: radii.md, borderWidth: 1, borderColor: colors.dangerBorder, backgroundColor: colors.dangerSurface },
  errorTitle: { color: colors.danger, fontWeight: '700', fontSize: 13 },
  errorText: { color: '#efd0cd', fontSize: 12, lineHeight: 17, marginTop: 2 },
  retry: { minHeight: 44, justifyContent: 'center' },
  retryText: { color: colors.danger, fontWeight: '800', fontSize: 13 },
  controls: { gap: spacing.lg },
  controlRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: 44 },
  controlBlock: { gap: spacing.sm },
  textInput: { flex: 1, minHeight: 44, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: radii.sm, paddingHorizontal: spacing.md },
  disabledControl: { opacity: 0.45 },
  controlError: { color: colors.danger, fontSize: 12 },
  controlLabel: { color: colors.text, fontSize: 15, fontWeight: '700' },
  controlValue: { color: colors.muted, fontSize: 14 },
  metaLabel: { color: colors.muted, fontSize: 14, textTransform: 'capitalize' },
  sliderRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  slider: { flex: 1, height: 44 },
  stepButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: 'transparent' },
  swatchSelected: { borderColor: colors.primaryLight },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  sectionTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
});

import Slider from '@react-native-community/slider';
import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Button, Card, Chip, HnSwitch, Icon, IconBubble, IconName } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { CommandState, useHomeData } from '@/state/HomeDataProvider';
import { buildDeviceCommand, buildPowerCommand, deviceControls, formatFreshness, resolveDisplayComponent } from '@/shared/core';
import { colors, radii, spacing } from '@/theme/tokens';

export function deviceIcon(device: any): IconName {
  const manual: Partial<Record<string, IconName>> = {
    home: 'home-outline', light: 'bulb-outline', plug: 'power-outline', switch: 'flash-outline',
    thermostat: 'thermometer-outline', cooling: 'snow-outline', wind: 'leaf-outline', weather: 'partly-sunny-outline',
    rain: 'rainy-outline', cloud: 'cloud-outline', sensor: 'hardware-chip-outline', door: 'enter-outline',
    lock: 'lock-closed-outline', water: 'water-outline', fire: 'flame-outline', battery: 'battery-half-outline',
    security: 'shield-checkmark-outline', camera: 'videocam-outline', fan: 'aperture-outline', audio: 'musical-notes-outline',
    antenna: 'radio-outline', cleaning: 'sparkles-outline', settings: 'settings-outline', key: 'key-outline',
  };
  const icon = typeof device?.icon === 'string' ? device.icon.toLowerCase() : '';
  if (manual[icon]) return manual[icon];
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

export function ControlRow({ device, control, disabled, onCommit }: { device: any; control: any; disabled: boolean; onCommit: (control: any, value: any) => void }) {
  const [draft, setDraft] = useState<number | null>(null);
  const [colorDraft, setColorDraft] = useState<string | null>(null);
  const [colorError, setColorError] = useState('');
  if (control.kind === 'toggle' || control.kind === 'checkbox') {
    return (
      <View style={styles.controlRow}>
        <View style={styles.flex}><Text style={styles.controlLabel}>{control.label}</Text><Text style={styles.controlValue}>{control.mixed ? (control.annotation || 'Mixed') : control.value ? 'On' : 'Off'}</Text></View>
        {control.kind === 'checkbox' ? <Pressable accessibilityRole="checkbox" accessibilityLabel={`${device.name} ${control.label}`} accessibilityState={{ checked: control.mixed ? 'mixed' : Boolean(control.value), disabled }} disabled={disabled} onPress={() => onCommit(control, control.mixed ? true : !control.value)} style={styles.stepButton}><Icon name={control.mixed ? 'remove-outline' : control.value ? 'checkbox-outline' : 'square-outline'} /></Pressable> : <HnSwitch label={`${device.name} ${control.label}`} value={Boolean(control.value)} mixed={control.mixed} disabled={disabled} onChange={(next) => onCommit(control, next)} />}
      </View>
    );
  }
  if ((control.kind === 'slider' || control.kind === 'stepper' || (control.kind === 'number' && !control.presentationOverride)) && Number.isFinite(control.min) && Number.isFinite(control.max)) {
    const step = control.step || 1;
    const current = draft ?? control.value;
    const numeric = Math.max(control.min, Math.min(control.max, Number.isFinite(Number(current)) && current !== '' ? Number(current) : control.min));
    const excluded = Array.isArray(control.raw?.range?.except) ? control.raw.range.except : [];
    const nextValue = (direction: number) => {
      let candidate = numeric;
      for (let index = 0; index <= excluded.length; index += 1) {
        const next = candidate + direction * step;
        if (next < control.min || next > control.max || next === candidate) return numeric;
        candidate = next;
        if (!excluded.some((value: unknown) => typeof value === 'number' && Math.abs(value - candidate) <= Number.EPSILON * Math.max(1, Math.abs(value), Math.abs(candidate)) * 4)) return candidate;
      }
      return numeric;
    };
    const lower = nextValue(-1), higher = nextValue(1);
    return (
      <View style={styles.controlBlock}>
        <View style={styles.controlRow}>
          <Text style={styles.controlLabel}>{control.label}</Text>
          <Text style={styles.controlValue}>{control.mixed && draft === null ? 'Mixed' : `${numeric}${control.unit ? ` ${control.unit}` : ''}`}</Text>
        </View>
        {control.mixed && control.annotation ? <Text style={styles.hint}>{control.annotation}</Text> : null}
        <View style={styles.sliderRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Decrease ${control.label}`} disabled={disabled || lower === numeric} onPress={() => onCommit(control, lower)} style={styles.stepButton}><Icon name="remove" /></Pressable>
          {control.kind !== 'stepper' ? <Slider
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
          /> : <Text style={styles.controlValue}>{numeric}{control.unit ? ` ${control.unit}` : ''}</Text>}
          <Pressable accessibilityRole="button" accessibilityLabel={`Increase ${control.label}`} disabled={disabled || higher === numeric} onPress={() => onCommit(control, higher)} style={styles.stepButton}><Icon name="add" /></Pressable>
        </View>
      </View>
    );
  }
  if (['select', 'segmented', 'radio', 'buttons'].includes(control.kind) && control.options.length) {
    return (
      <View style={styles.controlBlock}>
        <Text style={styles.controlLabel}>{control.label}</Text>
        {control.mixed ? <Text style={styles.hint}>{control.annotation || 'Mixed values'}</Text> : null}
        <View style={styles.options}>{control.options.map((option: any) => <Chip key={option.value} label={option.label} selected={!control.mixed && String(control.value) === option.value} disabled={disabled} onPress={() => onCommit(control, option.value)} />)}</View>
      </View>
    );
  }
  if (control.kind === 'color') {
    const swatches = ['#FFFFFF', '#FFD59A', '#FF8A65', '#7CC6FE', '#B39DDB', '#8BE9A8'];
    return (
      <View style={styles.controlBlock}>
        <Text style={styles.controlLabel}>{control.label}</Text>
        {control.mixed ? <Text style={styles.hint}>{control.annotation || 'Mixed values'}</Text> : null}
        <View style={styles.options}>{swatches.map((swatch) => <Pressable key={swatch} accessibilityRole="button" accessibilityLabel={`Set color ${swatch}`} accessibilityState={{ selected: !control.mixed && String(control.value).toUpperCase() === swatch, disabled }} disabled={disabled} onPress={() => onCommit(control, swatch)} style={[styles.swatch, { backgroundColor: swatch }, !control.mixed && String(control.value).toUpperCase() === swatch && styles.swatchSelected]} />)}</View>
        <View style={styles.sliderRow}>
          <TextInput accessibilityLabel={`${control.label} hex color`} editable={!disabled} value={colorDraft ?? String(control.value ?? '')} onChangeText={(text) => { setColorDraft(text); setColorError(''); }} autoCapitalize="characters" autoCorrect={false} placeholder="#RRGGBB" placeholderTextColor={colors.muted} style={styles.textInput} />
          <Pressable accessibilityRole="button" accessibilityLabel={`Set ${control.label} color`} disabled={disabled} onPress={() => { const value = (colorDraft ?? String(control.value ?? '')).trim(); if (!/^#[0-9a-f]{6}$/i.test(value)) { setColorError('Enter a color as #RRGGBB.'); return; } setColorError(''); setColorDraft(null); onCommit(control, value.toUpperCase()); }} style={[styles.stepButton, disabled && styles.disabledControl]}><Icon name="checkmark" size={18} /></Pressable>
        </View>
        {colorError ? <Text accessibilityRole="alert" style={styles.controlError}>{colorError}</Text> : null}
      </View>
    );
  }
  if (['number', 'slider', 'stepper', 'text', 'textarea'].includes(control.kind)) {
    return <TextControl control={control} disabled={disabled} onCommit={onCommit} />;
  }
  return <View style={styles.controlBlock}><Text style={styles.controlLabel}>{control.label}</Text><Text style={styles.hint}>This control is not available in the mobile app yet.</Text></View>;
}

function TextControl({ control, disabled, onCommit }: { control: any; disabled: boolean; onCommit: (control: any, value: any) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const numeric = control.kind === 'number' || control.kind === 'slider' || control.kind === 'stepper';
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
      {control.mixed ? <Text style={styles.hint}>{control.annotation || 'Mixed values'}</Text> : null}
      <View style={styles.sliderRow}>
        <TextInput accessibilityLabel={control.label} editable={!disabled} value={value} onChangeText={(text) => { setDraft(text); setError(''); }} keyboardType={numeric ? 'numbers-and-punctuation' : 'default'} multiline={control.kind === 'textarea'} style={styles.textInput} />
        <Pressable accessibilityRole="button" accessibilityLabel={`Set ${control.label}`} disabled={disabled} onPress={save} style={[styles.stepButton, disabled && styles.disabledControl]}><Icon name="checkmark" size={18} /></Pressable>
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.controlError}>{error}</Text> : null}
    </View>
  );
}

function StateValue({ label, value, capability }: { label: string; value: string | number | boolean; capability: any }) {
  const display = resolveDisplayComponent(capability, value);
  const range = capability?.range;
  const fraction = typeof value === 'number' && range && Number.isFinite(range.min) && Number.isFinite(range.max) && range.max > range.min
    ? Math.max(0, Math.min(1, (value - range.min) / (range.max - range.min))) : 0;
  const text = `${String(value)}${capability?.unit ? ` ${capability.unit}` : ''}`;
  if (display === 'progress' || display === 'gauge') {
    return <View style={styles.controlBlock} accessibilityLabel={`${label}: ${text}`}>
      <View style={styles.controlRow}><Text style={styles.metaLabel}>{label}</Text><Text style={styles.controlValue}>{text}</Text></View>
      {display === 'progress' ? <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${fraction * 100}%` }]} /></View> : <Svg width={64} height={64} viewBox="0 0 64 64" accessibilityElementsHidden><Circle cx={32} cy={32} r={25} fill="none" stroke={colors.surfaceRaised} strokeWidth={6} /><Circle cx={32} cy={32} r={25} fill="none" stroke={colors.primaryLight} strokeWidth={6} strokeDasharray={`${fraction * 157.08} 157.08`} rotation={-90} origin="32, 32" /></Svg>}
    </View>;
  }
  return <View style={styles.controlRow}><Text style={styles.metaLabel}>{label}</Text><Text style={[styles.controlValue, display === 'badge' && styles.stateBadge]}>{text}</Text></View>;
}

export function DeviceSheet({ device, onClose }: { device: any | null; onClose: () => void }) {
  const { commands, offline, sendDeviceCommand } = useHomeData();
  if (!device) return null;
  const command = commands[device.key];
  const controls = deviceControls(device.raw);
  const disabled = !canControl({ ...device, power: device.power === 'not-supported' ? 'unknown' : device.power }, command, offline);
  const commit = (control: any, value: any) => void sendDeviceCommand(device, buildDeviceCommand(control, value));
  const state = device.raw?.state && typeof device.raw.state === 'object' ? device.raw.state : {};
  const capabilities = [...(Array.isArray(device.raw?.capabilities) ? device.raw.capabilities : []), ...(Array.isArray(state.capabilities) ? state.capabilities : [])];
  const readOnly = Object.entries(state).filter((entry): entry is [string, string | number | boolean] => {
    const [key, value] = entry;
    return !controls.some((control: any) => [control.id, control.raw?.property].includes(key)) && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean');
  });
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
          {readOnly.map(([key, value]) => <StateValue key={key} label={key.replace(/[_-]+/g, ' ')} value={value} capability={capabilities.find((item: any) => [item.id, item.property, item.name].includes(key))} />)}
        </Card>
      ) : null}
      <Text style={styles.hint}>{formatFreshness(device.stateUpdatedAt || device.lastSeenAt)}{device.protocol ? ` · ${device.protocol}` : ''}</Text>
      <Button title="Device history" variant="secondary" icon="time-outline" onPress={() => { onClose(); router.push({ pathname: '/device/[id]', params: { id: device.key, section: 'history' } }); }} />
      <Button title="Advanced configuration" variant="secondary" icon="settings-outline" onPress={() => { onClose(); router.push({ pathname: '/device/[id]', params: { id: device.key, section: 'advanced' } }); }} />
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
  stateBadge: { backgroundColor: colors.surfaceRaised, borderRadius: radii.pill, overflow: 'hidden', paddingHorizontal: spacing.sm, paddingVertical: 4 },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: colors.surfaceRaised, overflow: 'hidden' },
  progressFill: { height: 8, backgroundColor: colors.primaryLight },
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

import Ionicons from '@expo/vector-icons/Ionicons';
import { ComponentProps, ReactNode, useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Platform, Pressable, StyleProp, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';

import { colors, radii, shadow, spacing, touchTarget } from '@/theme/tokens';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 20, color = colors.text }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} accessibilityElementsHidden importantForAccessibility="no" />;
}

export function Wordmark({ size = 17 }: { size?: number }) {
  return (
    <Text accessibilityRole="header" style={[styles.wordmark, { fontSize: size }]}>
      homenavi<Text style={styles.wordmarkDot}>.</Text>
    </Text>
  );
}

export function Card({ children, style, tone = 'default' }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: 'default' | 'deep' | 'warm' | 'danger' }) {
  return <View style={[styles.card, tone === 'deep' && styles.cardDeep, tone === 'warm' && styles.cardWarm, tone === 'danger' && styles.cardDanger, style]}>{children}</View>;
}

export function IconBubble({ name, tone = 'primary' }: { name: IconName; tone?: 'primary' | 'warm' | 'neutral' }) {
  const palette = tone === 'warm' ? [colors.warmSurface, colors.warm] : tone === 'neutral' ? [colors.surfaceRaised, colors.muted] : [colors.primarySurface, colors.primaryLight];
  return <View style={[styles.bubble, { backgroundColor: palette[0] }]}><Icon name={name} size={19} color={palette[1]} /></View>;
}

export function HnSwitch({ value, onChange, label, disabled = false, mixed = false, busy = false }: { value: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean; mixed?: boolean; busy?: boolean }) {
  const offset = mixed ? 8 : value ? 16 : 0;
  const reducedMotion = useReducedMotion();
  const [thumbPosition] = useState(() => new Animated.Value(offset));
  useEffect(() => {
    if (reducedMotion) {
      thumbPosition.stopAnimation();
      thumbPosition.setValue(offset);
      return;
    }
    const animation = Animated.spring(thumbPosition, { toValue: offset, stiffness: 400, damping: 34, mass: 0.7, useNativeDriver: Platform.OS !== 'web' });
    animation.start();
    return () => animation.stop();
  }, [offset, reducedMotion, thumbPosition]);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: mixed ? 'mixed' : value, disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      hitSlop={10}
      onPress={() => onChange(mixed ? true : !value)}
      style={({ pressed }) => [styles.switchTarget, pressed && styles.pressed]}
    >
      <View style={[styles.switchTrack, (value || mixed) && { backgroundColor: mixed ? colors.mixed : colors.primary }, (disabled || busy) && styles.disabled]}>
        <Animated.View style={[styles.switchThumb, { transform: [{ translateX: thumbPosition }] }]}>{busy ? <ActivityIndicator size="small" color={colors.primary} /> : null}</Animated.View>
      </View>
    </Pressable>
  );
}

export function Button({ title, onPress, variant = 'primary', icon, disabled, loading, accessibilityHint }: { title: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'text' | 'danger'; icon?: IconName; disabled?: boolean; loading?: boolean; accessibilityHint?: string }) {
  const color = variant === 'primary' ? '#ffffff' : variant === 'danger' ? colors.danger : variant === 'text' ? colors.primaryLight : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [styles.button, variant === 'primary' && styles.buttonPrimary, variant === 'secondary' && styles.buttonSecondary, variant === 'danger' && styles.buttonDanger, variant === 'text' && styles.buttonText, (disabled || loading) && styles.disabled, pressed && styles.pressed]}
    >
      {loading ? <ActivityIndicator color={color} /> : null}
      {!loading && icon ? <Icon name={icon} size={18} color={color} /> : null}
      <Text style={[styles.buttonLabel, { color }]}>{title}</Text>
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, disabled = false }: { label: string; selected?: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.chip, selected && styles.chipSelected, disabled && styles.disabled, pressed && styles.pressed]}>
      <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>{label}</Text>
    </Pressable>
  );
}

export function SearchField({ label, clearAction, ...props }: TextInputProps & { label: string; clearAction?: () => void }) {
  return (
    <View style={styles.search}>
      <Icon name="search" size={18} color={colors.muted} />
      <TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} clearButtonMode={clearAction ? 'never' : 'while-editing'} style={styles.searchInput} {...props} />
      {clearAction && props.value ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" accessibilityState={{ disabled: props.editable === false }} disabled={props.editable === false} onPress={clearAction} style={styles.searchClear}><Icon name="close-circle" size={19} color={colors.muted} /></Pressable> : null}
    </View>
  );
}

export function SegmentedControl<T extends string>({ value, options, onChange, label, indicator }: { value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; label: string; indicator?: ReactNode }) {
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={styles.segment}>
      {indicator}
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => onChange(option.value)} style={[styles.segmentItem, selected && !indicator && styles.segmentSelected]}>
            <Text style={[styles.segmentLabel, selected && styles.segmentLabelSelected]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Banner({ icon, title, message, actionLabel, onAction, tone = 'warm' }: { icon: IconName; title: string; message: string; actionLabel?: string; onAction?: () => void; tone?: 'warm' | 'danger' }) {
  return (
    <View accessibilityRole="alert" style={[styles.banner, tone === 'danger' && styles.cardDanger]}>
      <View style={[styles.bannerIcon, tone === 'danger' && { backgroundColor: 'rgba(230, 141, 131, 0.2)' }]}><Icon name={icon} size={20} color={tone === 'danger' ? colors.danger : colors.warm} /></View>
      <View style={styles.flex}>
        <Text style={styles.bannerTitle}>{title}</Text>
        <Text style={styles.bannerMessage}>{message}</Text>
        {actionLabel && onAction ? <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8} style={styles.bannerAction}><Text style={styles.link}>{actionLabel}</Text></Pressable> : null}
      </View>
    </View>
  );
}

export function EmptyState({ icon, title, message, actionLabel, onAction }: { icon: IconName; title: string; message: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={styles.empty}>
      <IconBubble name={icon} tone="neutral" />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyMessage}>{message}</Text>
      {actionLabel && onAction ? <Button title={actionLabel} variant="secondary" onPress={onAction} /> : null}
    </View>
  );
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => subscription.remove();
  }, []);
  return reduced;
}

export function SkeletonBlock({ width = '100%', height = 12, radius = 6, style }: { width?: number | `${number}%`; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced) return undefined;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 0.5, duration: 900, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(opacity, { toValue: 1, duration: 900, useNativeDriver: Platform.OS !== 'web' }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [opacity, reduced]);
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: 'rgba(255,255,255,0.09)', opacity }, style]} />;
}

export function SectionHeader({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={styles.sectionHeader}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      {detail ? <Text style={styles.sectionDetail}>{detail}</Text> : null}
    </View>
  );
}

export function Field({ label, error, hint, ...props }: TextInputProps & { label: string; error?: string; hint?: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput accessibilityLabel={label} accessibilityHint={hint} placeholderTextColor="#9eafb6" style={[styles.input, error ? styles.inputError : null]} {...props} />
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.45 },
  wordmark: { color: '#f4f5ef', fontWeight: '800', letterSpacing: -0.8 },
  wordmarkDot: { color: colors.primary },
  card: { backgroundColor: colors.surface, borderColor: colors.borderSoft, borderWidth: 1, borderRadius: radii.card, padding: spacing.lg, ...shadow },
  cardDeep: { backgroundColor: colors.surfaceDeep },
  cardWarm: { backgroundColor: '#363d40' },
  cardDanger: { backgroundColor: colors.dangerSurface, borderColor: colors.dangerBorder },
  bubble: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  switchTarget: { minWidth: touchTarget, minHeight: touchTarget, alignItems: 'center', justifyContent: 'center' },
  switchTrack: { width: 40, height: 24, borderRadius: 12, backgroundColor: colors.switchOff, padding: 3 },
  switchThumb: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 50, borderRadius: radii.md, paddingHorizontal: spacing.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  buttonPrimary: { backgroundColor: colors.primary },
  buttonSecondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  buttonDanger: { backgroundColor: colors.dangerSurface, borderWidth: 1, borderColor: colors.dangerBorder },
  buttonText: { minHeight: touchTarget, paddingHorizontal: 0, justifyContent: 'flex-start' },
  buttonLabel: { fontSize: 15, fontWeight: '700' },
  chip: { minHeight: touchTarget, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14, justifyContent: 'center' },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipLabel: { color: colors.text, fontSize: 13, fontWeight: '700' },
  chipLabelSelected: { color: colors.primaryInk },
  search: { minHeight: 46, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceDeep, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md },
  searchInput: { flex: 1, color: colors.text, fontSize: 16, minHeight: 44 },
  searchClear: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginRight: -spacing.md },
  segment: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceDeep },
  segmentItem: { flex: 1, minHeight: 40, borderRadius: radii.sm, alignItems: 'center', justifyContent: 'center' },
  segmentSelected: { backgroundColor: '#42564f' },
  segmentLabel: { color: '#d6e0e1', fontSize: 14, fontWeight: '700' },
  segmentLabelSelected: { color: '#e6ffec' },
  banner: { flexDirection: 'row', gap: spacing.md, padding: 14, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceDeep },
  bannerIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: colors.warmSurface, alignItems: 'center', justifyContent: 'center' },
  bannerTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  bannerMessage: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 3 },
  bannerAction: { minHeight: 36, justifyContent: 'center' },
  link: { color: colors.primaryLight, fontSize: 13, fontWeight: '700' },
  empty: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xxxl, paddingHorizontal: spacing.lg },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  emptyMessage: { color: colors.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: spacing.xxl, marginBottom: spacing.md },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  sectionDetail: { color: colors.muted, fontSize: 13 },
  field: { gap: 7 },
  fieldLabel: { color: colors.text, fontSize: 14, fontWeight: '700' },
  input: { minHeight: 50, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceDeep, color: colors.text, fontSize: 16, paddingHorizontal: 13 },
  inputError: { borderColor: '#e69b91' },
  fieldHint: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  fieldError: { color: colors.danger, fontSize: 13, lineHeight: 18 },
});

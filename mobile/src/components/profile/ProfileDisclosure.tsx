import { ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Card, Icon, IconName, useReducedMotion } from '@/components/ui/primitives';
import { colors, spacing } from '@/theme/tokens';

function DisclosureBody({ children, onClose }: { children: ReactNode | ((close: () => void) => ReactNode); onClose: () => void }) {
  return <>{typeof children === 'function' ? children(onClose) : children}</>;
}

export function ProfileDisclosure({ title, accessibilityLabel, detail, icon, children }: { title: string; accessibilityLabel?: string; detail: string; icon: IconName; children: ReactNode | ((close: () => void) => ReactNode) }) {
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const [height] = useState(() => new Animated.Value(0));
  const measuredHeight = useRef(0);
  const reducedMotion = useReducedMotion();
  useEffect(() => () => { progress.stopAnimation(); height.stopAnimation(); }, [height, progress]);

  const animate = (next: boolean, contentHeight: number) => {
    progress.stopAnimation();
    height.stopAnimation();
    if (reducedMotion) {
      progress.setValue(next ? 1 : 0);
      height.setValue(next ? contentHeight : 0);
      if (!next) setVisible(false);
      return;
    }
    Animated.parallel([
      Animated.timing(height, { toValue: next ? contentHeight : 0, duration: next ? 210 : 160, useNativeDriver: false }),
      Animated.timing(progress, { toValue: next ? 1 : 0, duration: next ? 180 : 140, useNativeDriver: Platform.OS !== 'web' }),
    ]).start(({ finished }) => {
      if (finished && !next) setVisible(false);
    });
  };
  const setExpanded = (next: boolean) => {
    if (next === open) return;
    setOpen(next);
    if (next) {
      setVisible(true);
      if (measuredHeight.current) animate(true, measuredHeight.current);
    } else animate(false, 0);
  };

  return <Card style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel || title} accessibilityHint={detail} accessibilityState={{ expanded: open }} onPress={() => setExpanded(!open)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.icon}><Icon name={icon} color={colors.primaryLight} size={19} /></View>
      <View style={styles.copy}><Text style={styles.title}>{title}</Text><Text style={styles.detail}>{detail}</Text></View>
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
    </Pressable>
    {visible ? <Animated.View pointerEvents={open ? 'auto' : 'none'} accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} style={[styles.viewport, { height }]}>
      <Animated.View testID="profile-disclosure-content" onLayout={(event) => {
        const nextHeight = event.nativeEvent.layout.height;
        if (nextHeight > 0 && nextHeight !== measuredHeight.current) {
          measuredHeight.current = nextHeight;
          if (open) animate(true, nextHeight);
        } else if (open && nextHeight > 0) animate(true, nextHeight);
      }} style={[styles.content, { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-5, 0] }) }] }]}><DisclosureBody onClose={() => setExpanded(false)}>{children}</DisclosureBody></Animated.View>
    </Animated.View> : null}
  </Card>;
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  pressed: { opacity: 0.72 },
  icon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySurface },
  copy: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  detail: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 3 },
  viewport: { overflow: 'hidden' },
  content: { position: 'absolute', top: 0, left: 0, right: 0, gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
});

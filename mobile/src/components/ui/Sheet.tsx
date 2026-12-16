import { ReactNode, useEffect } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, interpolate, Extrapolation, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useReducedMotion } from '@/components/ui/primitives';
import { colors, spacing } from '@/theme/tokens';

const spring = { damping: 32, stiffness: 340, mass: 0.9 };

export function Sheet({ visible, title, subtitle, onClose, children, dismissDisabled = false }: { visible: boolean; title: string; subtitle?: string; onClose: () => void; children: ReactNode; dismissDisabled?: boolean }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const offset = useSharedValue(height);
  const startOffset = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const headerHeight = useSharedValue(0);
  const canDrag = useSharedValue(false);
  const closing = useSharedValue(false);
  const nativeScroll = useNativeGesture({});

  useEffect(() => {
    if (!visible) {
      offset.set(height);
      closing.set(false);
      scrollY.set(0);
      return;
    }
    if (closing.get()) return;
    offset.set(reducedMotion ? 0 : withSpring(0, spring));
  }, [visible, height, reducedMotion, offset, closing, scrollY]);

  const dismiss = () => {
    if (dismissDisabled || closing.get()) return;
    if (reducedMotion) {
      onClose();
      return;
    }
    closing.set(true);
    offset.set(withTiming(height, { duration: 220, easing: Easing.in(Easing.cubic) }, (finished) => {
      if (finished) scheduleOnRN(onClose);
    }));
  };

  const pan = usePanGesture({
    testID: 'sheet-pan',
    enabled: !dismissDisabled,
    simultaneousWith: nativeScroll,
    activeOffsetY: [-12, 8],
    failOffsetX: [-18, 18],
    maxPointers: 1,
    onActivate: (event) => {
      if (closing.value) return;
      canDrag.set(scrollY.value <= 0 || event.y - event.translationY <= headerHeight.value);
      if (canDrag.value) {
        cancelAnimation(offset);
        startOffset.set(offset.value - event.translationY);
      }
    },
    onUpdate: (event) => {
      if (canDrag.value && !closing.value) offset.set(Math.max(0, startOffset.value + event.translationY));
    },
    onDeactivate: (event) => {
      if (!canDrag.value || closing.value) return;
      if (!event.canceled && (offset.value > Math.min(140, height * 0.16) || (event.velocityY > 900 && offset.value > 15))) {
        closing.set(true);
        if (reducedMotion) {
          scheduleOnRN(onClose);
        } else {
          offset.set(withTiming(height, { duration: 220, easing: Easing.in(Easing.cubic) }, (finished) => {
            if (finished) scheduleOnRN(onClose);
          }));
        }
      } else {
        offset.set(reducedMotion ? 0 : withSpring(0, spring));
      }
      canDrag.set(false);
    },
  });
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.set(Math.max(0, event.contentOffset.y));
  });
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(offset.value, [0, height * 0.6], [0.48, 0], Extrapolation.CLAMP),
  }));

  return (
    <Modal visible={visible} animationType="none" transparent onRequestClose={dismiss} statusBarTranslucent supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}>
      <GestureHandlerRootView style={styles.root}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} />
          <Pressable accessibilityRole="button" accessibilityLabel="Close" accessibilityState={{ disabled: dismissDisabled }} disabled={dismissDisabled} style={StyleSheet.absoluteFill} onPress={dismiss} />
          <GestureDetector gesture={pan}>
            <Animated.View testID="sheet-panel" accessibilityViewIsModal onAccessibilityEscape={dismiss} style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xxl, paddingLeft: insets.left + spacing.xl, paddingRight: insets.right + spacing.xl }, sheetStyle]}>
              <View testID="sheet-header" onLayout={(event) => headerHeight.set(event.nativeEvent.layout.height + spacing.sm)}>
                <View style={styles.handle} />
                <View style={styles.head}>
                  <View style={styles.headCopy}>
                    <Text accessibilityRole="header" accessibilityHint={dismissDisabled ? 'Please wait for the current action to finish.' : 'Swipe down to dismiss, or use the close action.'} accessibilityActions={dismissDisabled ? [] : [{ name: 'dismiss', label: 'Close' }]} onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === 'dismiss') dismiss(); }} style={styles.title}>{title}</Text>
                    {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
                  </View>
                </View>
              </View>
              <GestureDetector gesture={nativeScroll}>
                <Animated.ScrollView testID="sheet-content" bounces={false} onScroll={onScroll} scrollEventThrottle={16} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>{children}</Animated.ScrollView>
              </GestureDetector>
            </Animated.View>
          </GestureDetector>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: '#071013' },
  sheet: { maxHeight: '88%', backgroundColor: colors.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingTop: spacing.sm },
  handle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 4, backgroundColor: colors.muted, marginBottom: spacing.lg },
  head: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  headCopy: { flex: 1, minWidth: 0 },
  title: { color: '#f1f7f3', fontSize: 24, fontWeight: '700', letterSpacing: -0.6 },
  subtitle: { color: colors.muted, fontSize: 13, marginTop: 6, lineHeight: 18 },
  body: { paddingTop: spacing.xl, gap: spacing.lg },
});

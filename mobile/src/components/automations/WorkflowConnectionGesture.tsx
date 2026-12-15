import { StyleSheet, View } from 'react-native';
import { GestureDetector, useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import Animated, { SharedValue, useAnimatedProps, useSharedValue } from 'react-native-reanimated';
import { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { colors } from '@/theme/tokens';

export type ConnectionAnchor = { id: string; x: number; y: number };
type Preview = { active: SharedValue<boolean>; x1: SharedValue<number>; y1: SharedValue<number>; x2: SharedValue<number>; y2: SharedValue<number> };
const PORT_SIZE = 44;
const HIT_RADIUS = 30;
const AnimatedPath = Animated.createAnimatedComponent(Path);

export function connectionTargetAt(anchors: ConnectionAnchor[], x: number, y: number): string | null {
  let closest: string | null = null;
  let distance = HIT_RADIUS * HIT_RADIUS;
  for (const anchor of anchors) {
    const next = (anchor.x - x) ** 2 + (anchor.y - y) ** 2;
    if (next <= distance) { distance = next; closest = anchor.id; }
  }
  return closest;
}

export function connectionPreviewPath(x1: number, y1: number, x2: number, y2: number): string {
  'worklet';
  const control = Math.max(35, Math.abs(x2 - x1) * 0.5);
  return `M ${x1} ${y1} C ${x1 + control} ${y1}, ${x2 - control} ${y2}, ${x2} ${y2}`;
}

export function useConnectionPreview(): Preview {
  const active = useSharedValue(false);
  const x1 = useSharedValue(0);
  const y1 = useSharedValue(0);
  const x2 = useSharedValue(0);
  const y2 = useSharedValue(0);
  return { active, x1, y1, x2, y2 };
}

export function ConnectionPreview({ preview }: { preview: Preview }) {
  const animatedProps = useAnimatedProps(() => ({
    d: preview.active.value ? connectionPreviewPath(preview.x1.value, preview.y1.value, preview.x2.value, preview.y2.value) : '',
  }));
  return <AnimatedPath testID="workflow-connection-preview" animatedProps={animatedProps} stroke={colors.primaryLight} strokeWidth={3} strokeDasharray="7 5" fill="none" />;
}

export function ConnectionInput({ anchor }: { anchor: ConnectionAnchor }) {
  return <View pointerEvents="none" style={[styles.input, { left: anchor.x - 6, top: anchor.y - 6 }]} />;
}

export function ConnectionOutput({ anchor, preview, horizontal, vertical, onDrop }: { anchor: ConnectionAnchor; preview: Preview; horizontal: ReturnType<typeof useNativeGesture>; vertical: ReturnType<typeof useNativeGesture>; onDrop: (id: string, x: number, y: number) => void }) {
  const touchX = useSharedValue(0);
  const touchY = useSharedValue(0);
  const pan = usePanGesture({
    testID: `workflow-connect-${anchor.id}`,
    block: [horizontal, vertical],
    minDistance: 3,
    maxPointers: 1,
    shouldCancelWhenOutside: false,
    onBegin: (event) => {
      touchX.set(event.x - PORT_SIZE / 2);
      touchY.set(event.y - PORT_SIZE / 2);
    },
    onActivate: (event) => {
      preview.x1.set(anchor.x);
      preview.y1.set(anchor.y);
      preview.x2.set(anchor.x + touchX.value + event.translationX);
      preview.y2.set(anchor.y + touchY.value + event.translationY);
      preview.active.set(true);
    },
    onUpdate: (event) => {
      preview.x2.set(anchor.x + touchX.value + event.translationX);
      preview.y2.set(anchor.y + touchY.value + event.translationY);
    },
    onDeactivate: (event) => {
      if (!event.canceled) scheduleOnRN(onDrop, anchor.id, anchor.x + touchX.value + event.translationX, anchor.y + touchY.value + event.translationY);
      preview.active.set(false);
    },
    onFinalize: () => { preview.active.set(false); },
  });
  return (
    <GestureDetector gesture={pan} touchAction="none">
      <View testID={`workflow-output-${anchor.id}`} accessible={false} style={[styles.outputTouch, { left: anchor.x - PORT_SIZE / 2, top: anchor.y - PORT_SIZE / 2 }]}>
        <View style={styles.output} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  input: { position: 'absolute', width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primaryLight, borderWidth: 2, borderColor: colors.surface },
  outputTouch: { position: 'absolute', width: PORT_SIZE, height: PORT_SIZE, alignItems: 'center', justifyContent: 'center' },
  output: { width: 16, height: 16, borderRadius: 8, backgroundColor: colors.primaryLight, borderWidth: 2, borderColor: colors.surface },
});

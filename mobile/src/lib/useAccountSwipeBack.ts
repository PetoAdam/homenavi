import { router } from 'expo-router';
import { Platform } from 'react-native';
import { useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';

export function backToMore() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/more');
}

export function backToDevices() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/devices');
}

export function useAccountSwipeBack(onBack = backToMore) {
  const scroll = useNativeGesture({});
  const swipe = usePanGesture({
    testID: 'account-swipe-back',
    enabled: Platform.OS !== 'ios',
    hitSlop: { left: 0, width: 32 },
    maxPointers: 1,
    activeOffsetX: 20,
    failOffsetY: [-15, 15],
    block: scroll,
    onDeactivate: (event) => {
      const horizontal = event.translationX > Math.abs(event.translationY) * 1.25;
      if (!event.canceled && horizontal && (event.translationX >= 70 || (event.translationX >= 30 && event.velocityX >= 600))) {
        scheduleOnRN(onBack);
      }
    },
  });
  return { swipe, scroll };
}

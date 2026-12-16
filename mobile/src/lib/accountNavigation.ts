import type { ComponentProps } from 'react';
import type { Stack } from 'expo-router';

type ScreenOptions = NonNullable<ComponentProps<typeof Stack.Screen>['options']>;

export function accountScreenOptions(reducedMotion: boolean): ScreenOptions {
  return {
    animation: reducedMotion ? 'none' : 'ios_from_right',
    gestureEnabled: true,
    fullScreenGestureEnabled: !reducedMotion,
    animationMatchesGesture: !reducedMotion,
    gestureDirection: 'horizontal',
  };
}

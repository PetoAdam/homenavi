import { BlurView } from 'expo-blur';
import { router, Tabs } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon, IconName, useReducedMotion } from '@/components/ui/primitives';
import { NavigationVisibilityProvider, useNavigationVisibility } from '@/components/ui/NavigationVisibility';
import { colors, shadow } from '@/theme/tokens';

const TABS: Record<string, { label: string; icon: IconName; activeIcon: IconName }> = {
  index: { label: 'Home', icon: 'home-outline', activeIcon: 'home' },
  devices: { label: 'Devices', icon: 'bulb-outline', activeIcon: 'bulb' },
  map: { label: 'Map', icon: 'map-outline', activeIcon: 'map' },
  automations: { label: 'Automations', icon: 'flash-outline', activeIcon: 'flash' },
  more: { label: 'More', icon: 'ellipsis-horizontal-circle-outline', activeIcon: 'ellipsis-horizontal-circle' },
};

export function FloatingTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const { hidden, setHidden } = useNavigationVisibility();
  const [width, setWidth] = useState(0);
  const selection = useSharedValue(state.index);
  const visibility = useSharedValue(0);
  const didDrag = useSharedValue(false);
  const pointerDown = useSharedValue(false);
  const visibleRoutes = state.routes.filter((route) => TABS[route.name]);
  const selectedIndex = visibleRoutes.findIndex((route) => route.key === state.routes[state.index]?.key);

  useEffect(() => {
    if (selectedIndex < 0) return;
    selection.set(reducedMotion ? selectedIndex : withSpring(selectedIndex, { stiffness: 340, damping: 32, mass: 0.8 }));
  }, [selectedIndex, selection, reducedMotion]);

  useEffect(() => {
    setHidden(false);
  }, [state.index, setHidden]);

  useEffect(() => {
    visibility.set(reducedMotion ? Number(hidden) : withTiming(Number(hidden), { duration: 220, easing: Easing.out(Easing.cubic) }));
  }, [hidden, reducedMotion, visibility]);

  const tabWidth = visibleRoutes.length ? width / visibleRoutes.length : 0;
  const navWidth = Math.max(0, Math.min(600, screenWidth - insets.left - insets.right - 32));
  const navLeft = insets.left + (screenWidth - insets.left - insets.right - navWidth) / 2;
  const selectTab = useCallback((index: number) => {
    const route = visibleRoutes[index];
    if (!route) return;
    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (event.defaultPrevented || route.key === state.routes[state.index]?.key) {
      selection.set(reducedMotion ? selectedIndex : withSpring(selectedIndex, { stiffness: 340, damping: 32, mass: 0.8 }));
      return;
    }
    if (route.name === 'devices') router.navigate({ pathname: '/devices', params: { collection: 'devices' } });
    else navigateToTab(route.key);
  }, [emitter, navigateToTab, reducedMotion, selectedIndex, selection, state.index, state.routes, visibleRoutes]);

  const clearDragSuppression = useCallback(() => {
    setTimeout(() => {
      if (!pointerDown.get()) didDrag.set(false);
    }, 100);
  }, [didDrag, pointerDown]);

  const drag = usePanGesture({
    testID: 'navigation-pan',
    enabled: !hidden && tabWidth > 0,
    activeOffsetX: [-8, 8],
    failOffsetY: [-14, 14],
    maxPointers: 1,
    onBegin: () => {
      pointerDown.set(true);
      didDrag.set(false);
    },
    onActivate: () => didDrag.set(true),
    onUpdate: (event) => {
      selection.set(Math.max(0, Math.min(visibleRoutes.length - 1, (event.x - 6) / tabWidth - 0.5)));
    },
    onDeactivate: (event) => {
      if (event.canceled) {
        selection.set(reducedMotion ? selectedIndex : withSpring(selectedIndex, { stiffness: 340, damping: 32, mass: 0.8 }));
        return;
      }
      const target = Math.max(0, Math.min(visibleRoutes.length - 1, Math.floor((event.x - 6) / tabWidth)));
      selection.set(reducedMotion ? target : withSpring(target, { stiffness: 340, damping: 32, mass: 0.8 }));
      scheduleOnRN(selectTab, target);
    },
    onFinalize: () => {
      pointerDown.set(false);
      if (didDrag.value) scheduleOnRN(clearDragSuppression);
    },
  });
  const indicatorStyle = useAnimatedStyle(() => ({ transform: [{ translateX: selection.value * tabWidth }] }));
  const barStyle = useAnimatedStyle(() => ({
    opacity: 1 - visibility.value,
    transform: [{ translateY: visibility.value * (Math.max(insets.bottom, 10) + 90) }],
  }));
  return (
    <Animated.View testID="navigation-bar" style={[styles.wrap, { left: navLeft, width: navWidth, bottom: Math.max(insets.bottom - 8, 6) }, barStyle]} pointerEvents={hidden ? 'none' : 'box-none'} accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}>
      <View style={styles.bar}>
        {Platform.OS !== 'android' ? <BlurView intensity={35} tint="dark" style={StyleSheet.absoluteFill} /> : null}
        <GestureDetector gesture={drag}>
          <View testID="navigation-row" accessibilityRole="tablist" style={styles.row} onLayout={(event) => setWidth(event.nativeEvent.layout.width - 12)}>
          {tabWidth > 0 && selectedIndex >= 0 ? (
            <Animated.View pointerEvents="none" style={[styles.indicator, { width: tabWidth - 4 }, indicatorStyle]} />
          ) : null}
          {state.routes.map((route, index) => {
            const tab = TABS[route.name];
            if (!tab) return null;
            const focused = state.index === index;
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityLabel={tab.label}
                accessibilityState={{ selected: focused }}
                aria-selected={focused}
                onPress={() => {
                  if (!didDrag.get()) selectTab(visibleRoutes.findIndex((item) => item.key === route.key));
                }}
                style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
              >
                <Icon name={focused ? tab.activeIcon : tab.icon} size={23} color={focused ? colors.primaryLight : '#c4d2d3'} />
              </Pressable>
            );
          })}
          </View>
        </GestureDetector>
      </View>
    </Animated.View>
  );
}

export default function TabsLayout() {
  return (
    <NavigationVisibilityProvider>
      <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }} tabBar={(props) => <FloatingTabBar {...props} />}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="devices" />
        <Tabs.Screen name="map" />
        <Tabs.Screen name="automations" />
        <Tabs.Screen name="more" />
      </Tabs>
    </NavigationVisibilityProvider>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', ...shadow },
  bar: { borderRadius: 32, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(229, 244, 241, 0.2)', backgroundColor: Platform.OS === 'android' ? 'rgba(48, 63, 73, 0.82)' : 'rgba(42, 55, 64, 0.45)' },
  row: { flexDirection: 'row', padding: 6 },
  indicator: { position: 'absolute', left: 8, top: 6, bottom: 6, borderRadius: 22, backgroundColor: 'rgba(142, 197, 165, 0.16)', borderWidth: 1, borderColor: 'rgba(201, 237, 211, 0.1)' },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.62 },
});

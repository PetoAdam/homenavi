import { useIsFocused } from 'expo-router';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Easing, NativeScrollEvent, NativeSyntheticEvent, Platform, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureDetector, useNativeGesture } from 'react-native-gesture-handler';

import { Banner, useReducedMotion, Wordmark } from '@/components/ui/primitives';
import { useNavigationVisibility } from '@/components/ui/NavigationVisibility';
import { useHomeData } from '@/state/HomeDataProvider';
import { colors, spacing } from '@/theme/tokens';

export const TAB_BAR_CLEARANCE = 68;
const webHorizontalGestureScroll = { flexGrow: 1, touchAction: 'pan-y' as const };

export function Screen({ title, subtitle, children, refreshable = true, showOffline = true, showRealtime = true, headerAccessory, scrollGesture, horizontalSwipe = false, onScrollMetrics }: { title?: string; subtitle?: string; children: ReactNode; refreshable?: boolean; showOffline?: boolean; showRealtime?: boolean; headerAccessory?: ReactNode; scrollGesture?: ReturnType<typeof useNativeGesture>; horizontalSwipe?: boolean; onScrollMetrics?: (event: NativeScrollEvent) => void }) {
  const insets = useSafeAreaInsets();
  const { refresh, offline, freshness, usingOfflineCache, missingOfflineDomains, cacheError, realtimeDisconnected } = useHomeData();
  const focused = useIsFocused();
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const refreshGeneration = useRef(0);
  const reducedMotion = useReducedMotion();
  const { setHidden: setNavigationHidden } = useNavigationVisibility();
  const [translate] = useState(() => new Animated.Value(0));
  const lastOffset = useRef(0);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!focused) return undefined;
    return () => {
      refreshGeneration.current += 1;
      setPullRefreshing(false);
    };
  }, [focused]);

  const onRefresh = () => {
    const generation = ++refreshGeneration.current;
    setPullRefreshing(true);
    void refresh()
      .catch((error: unknown) => console.warn('Refresh failed.', error))
      .finally(() => {
        if (refreshGeneration.current === generation) setPullRefreshing(false);
      });
  };

  const setTopBarHidden = (nextHidden: boolean) => {
    setNavigationHidden(nextHidden);
    if (nextHidden === hidden) return;
    setHidden(nextHidden);
    if (reducedMotion) translate.setValue(nextHidden ? -48 : 0);
    else Animated.timing(translate, { toValue: nextHidden ? -48 : 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    onScrollMetrics?.(event.nativeEvent);
    const offset = Math.max(0, event.nativeEvent.contentOffset.y);
    if (offset <= 8) {
      setTopBarHidden(false);
      lastOffset.current = offset;
    } else if (offset > lastOffset.current + 10) {
      setTopBarHidden(true);
      lastOffset.current = offset;
    } else if (offset < lastOffset.current - 10) {
      setTopBarHidden(false);
      lastOffset.current = offset;
    }
  };

  // iOS can retain a native pull animation across tab detachment, even before onRefresh fires.
  const refreshControlKey = Platform.OS === 'ios' ? (focused ? 'focused' : 'blurred') : undefined;
  const content = <Animated.ScrollView
        testID="screen-scroll"
        style={Platform.OS === 'web' && horizontalSwipe ? webHorizontalGestureScroll : undefined}
        contentContainerStyle={{ paddingTop: insets.top + 50, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE, paddingLeft: insets.left + spacing.lg, paddingRight: insets.right + spacing.lg }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshable ? <RefreshControl key={refreshControlKey} refreshing={focused && pullRefreshing} onRefresh={onRefresh} tintColor={colors.primaryLight} colors={[colors.primary]} progressViewOffset={insets.top + 40} /> : undefined}
      >
        {showOffline && offline ? (
          <View style={styles.banner}>
            <Banner icon="cloud-offline-outline" title="Offline" message={`${usingOfflineCache ? 'Showing saved data. Access cannot be reverified until reconnect.' : 'Showing last known data.'} Controls are unavailable. ${freshness}.${usingOfflineCache && missingOfflineDomains?.length ? ' Some saved sections are unavailable.' : ''}`} actionLabel="Try again" onAction={refresh} />
          </View>
        ) : null}
        {showOffline && showRealtime && !offline && realtimeDisconnected ? <View style={styles.banner}><Banner icon="cloud-offline-outline" title="Live updates disconnected" message="Reconnecting. Displayed device state may be out of date." actionLabel="Refresh" onAction={refresh} /></View> : null}
        {cacheError ? <Text accessibilityRole="alert" style={styles.cacheError}>Offline cache: {cacheError}</Text> : null}
        {title ? (
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <Text accessibilityRole="header" style={styles.title}>{title}</Text>
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
            {headerAccessory}
          </View>
        ) : null}
        {children}
      </Animated.ScrollView>;
  return (
    <View style={styles.root}>
      <View style={[styles.statusArea, { height: insets.top }]} />
      <Animated.View testID="screen-top-bar" pointerEvents={hidden ? 'none' : 'auto'} accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'} style={[styles.topBar, { top: insets.top, paddingLeft: insets.left + spacing.lg, paddingRight: insets.right + spacing.lg, opacity: translate.interpolate({ inputRange: [-48, 0], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ translateY: translate }] }]}>
        <Wordmark />
      </Animated.View>
      {scrollGesture ? <GestureDetector gesture={scrollGesture} touchAction="pan-y">{content}</GestureDetector> : content}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  statusArea: { position: 'absolute', zIndex: 3, top: 0, left: 0, right: 0, backgroundColor: colors.background },
  topBar: { position: 'absolute', zIndex: 2, left: 0, right: 0, height: 44, justifyContent: 'center', backgroundColor: colors.background },
  banner: { marginBottom: spacing.lg },
  cacheError: { color: colors.danger, marginBottom: spacing.md },
  header: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.md, marginBottom: spacing.md },
  headerCopy: { flex: 1, minWidth: 0 },
  title: { color: '#f1f7f3', fontSize: 30, fontWeight: '800', letterSpacing: -1.2 },
  subtitle: { color: colors.muted, fontSize: 14, marginTop: 6 },
});

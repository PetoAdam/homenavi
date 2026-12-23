import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { AccessibilityInfo, Platform, StyleSheet, Text } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaInsetsContext, SafeAreaProvider } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/js-tabs';

import { FloatingTabBar } from '@/app/(tabs)/_layout';
import AuthFlow from '@/app/(auth)/index';
import { NavigationVisibilityProvider, useNavigationVisibility } from '@/components/ui/NavigationVisibility';
import { Screen } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';

const mockScreenHome = { refresh: jest.fn<() => Promise<void>>(), refreshing: false, offline: false, freshness: '', realtimeDisconnected: false };
let mockFocused = true;
jest.mock('expo-router', () => ({ router: { navigate: jest.fn() }, useIsFocused: () => mockFocused }));
jest.mock('@/state/HomeDataProvider', () => ({
  useHomeData: () => mockScreenHome,
}));
jest.mock('@/state/SessionProvider', () => ({
  useSession: () => ({ status: 'needs-server', defaultServerUrl: '', error: '' }),
}));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } };

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  mockScreenHome.offline = false;
  mockScreenHome.refreshing = false;
  mockScreenHome.realtimeDisconnected = false;
  mockFocused = true;
  mockScreenHome.refresh.mockReset();
  mockScreenHome.refresh.mockResolvedValue();
});

test('a short sheet drag snaps back, while a longer drag dismisses', async () => {
  const onClose = jest.fn();
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={metrics}>
        <Sheet visible title="Device" onClose={onClose}><Text>Controls</Text></Sheet>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  await act(async () => {});
  const gesture = getByGestureTestId('sheet-pan');
  await act(async () => {
    fireGestureHandler(gesture, [
      { state: State.BEGAN, y: 20, translationY: 0 },
      { state: State.ACTIVE, y: 30, translationY: 10 },
      { state: State.ACTIVE, y: 70, translationY: 50 },
      { state: State.END, y: 70, translationY: 50, velocityY: 0 },
    ]);
  });
  expect(onClose).not.toHaveBeenCalled();
  await fireEvent(screen.getByTestId('sheet-header'), 'layout', { nativeEvent: { layout: { height: 80, width: 350 } } });
  await fireEvent.scroll(screen.getByTestId('sheet-content'), { nativeEvent: { contentOffset: { x: 0, y: 100 } } });
  await act(async () => {
    fireGestureHandler(gesture, [
      { state: State.BEGAN, y: 200, translationY: 0 },
      { state: State.ACTIVE, y: 210, translationY: 10 },
      { state: State.ACTIVE, y: 400, translationY: 200 },
      { state: State.END, y: 400, translationY: 200, velocityY: 0 },
    ]);
  });
  expect(onClose).not.toHaveBeenCalled();
  await fireEvent.scroll(screen.getByTestId('sheet-content'), { nativeEvent: { contentOffset: { x: 0, y: 0 } } });
  await act(async () => {
    fireGestureHandler(gesture, [
      { state: State.BEGAN, y: 20, translationY: 0 },
      { state: State.ACTIVE, y: 30, translationY: 10 },
      { state: State.ACTIVE, y: 220, translationY: 200 },
      { state: State.CANCELLED, y: 220, translationY: 200, velocityY: 0 },
    ]);
  });
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => {
    fireGestureHandler(gesture, [
      { state: State.BEGAN, y: 20, translationY: 0 },
      { state: State.ACTIVE, y: 30, translationY: 10 },
      { state: State.ACTIVE, y: 220, translationY: 200 },
      { state: State.END, y: 220, translationY: 200, velocityY: 0 },
    ]);
  });
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});

test('the accessible dismiss action closes a sheet without a close icon', async () => {
  const onClose = jest.fn();
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={metrics}>
        <Sheet visible title="Device" onClose={onClose}><Text>Controls</Text></Sheet>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  await act(async () => {});
  expect(screen.queryByLabelText('Close Device')).toBeNull();
  await fireEvent(screen.getByRole('header', { name: 'Device' }), 'accessibilityAction', { nativeEvent: { actionName: 'dismiss' } });
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('a busy sheet cannot be dismissed by its backdrop or accessibility action', async () => {
  const onClose = jest.fn();
  await render(<GestureHandlerRootView><SafeAreaProvider initialMetrics={metrics}><Sheet visible title="Saving" dismissDisabled onClose={onClose}><Text>Working</Text></Sheet></SafeAreaProvider></GestureHandlerRootView>);
  const close = screen.getByLabelText('Close');
  expect(close.props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(close);
  await fireEvent(screen.getByText('Saving'), 'accessibilityAction', { nativeEvent: { actionName: 'dismiss' } });
  expect(onClose).not.toHaveBeenCalled();
});

test('dragging across the navigation bar selects the release target', async () => {
  const navigateToTab = jest.fn();
  const emit = jest.fn((event: { type: string; target?: string; canPreventDefault?: boolean }) => ({ type: event.type, target: event.target, defaultPrevented: false, preventDefault: () => {} }));
  const props = {
    state: { index: 0, routes: [{ key: 'home', name: 'index' }, { key: 'map', name: 'map' }] },
    emitter: { emit },
    navigateToTab,
    descriptors: {},
    insets: metrics.insets,
  } as BottomTabBarProps;
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={metrics}>
        <NavigationVisibilityProvider><FloatingTabBar {...props} /></NavigationVisibilityProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  const homeTab = screen.getByRole('tab', { name: 'Home' });
  expect(within(homeTab).queryByText('Home')).toBeNull();
  expect(homeTab.props.accessibilityState.selected).toBe(true);
  expect(StyleSheet.flatten(homeTab.props.style).minHeight).toBe(44);
  expect(StyleSheet.flatten(screen.getByTestId('navigation-bar').props.style).bottom).toBe(26);
  await fireEvent(screen.getByTestId('navigation-row'), 'layout', { nativeEvent: { layout: { width: 380, height: 66 } } });
  await act(async () => {
    fireGestureHandler(getByGestureTestId('navigation-pan'), [
      { state: State.BEGAN, x: 40 },
      { state: State.ACTIVE, x: 80 },
      { state: State.ACTIVE, x: 300 },
      { state: State.END, x: 300 },
    ]);
  });
  await waitFor(() => expect(navigateToTab).toHaveBeenCalledWith('map'));
  expect(emit).toHaveBeenCalledWith({ type: 'tabPress', target: 'map', canPreventDefault: true });
});

function VisibilityProbe() {
  const { hidden } = useNavigationVisibility();
  return <Text>{hidden ? 'Navigation hidden' : 'Navigation visible'}</Text>;
}

test('scrolling down hides navigation and scrolling up reveals it', async () => {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <NavigationVisibilityProvider>
        <Screen><Text>Content</Text></Screen>
        <VisibilityProbe />
      </NavigationVisibilityProvider>
    </SafeAreaProvider>,
  );
  await fireEvent.scroll(screen.getByTestId('screen-scroll'), { nativeEvent: { contentOffset: { x: 0, y: 120 } } });
  expect(screen.getByText('Navigation hidden')).toBeTruthy();
  await fireEvent.scroll(screen.getByTestId('screen-scroll'), { nativeEvent: { contentOffset: { x: 0, y: 80 } } });
  expect(screen.getByText('Navigation visible')).toBeTruthy();
});

test('switching tabs clears the pull indicator without canceling refresh or interfering with a later pull', async () => {
  let finishFirst!: () => void;
  let finishSecond!: () => void;
  mockScreenHome.refresh
    .mockReturnValueOnce(new Promise<void>((resolve) => { finishFirst = resolve; }))
    .mockReturnValueOnce(new Promise<void>((resolve) => { finishSecond = resolve; }));
  const content = () => <SafeAreaProvider initialMetrics={metrics}><Screen><Text>Content</Text></Screen></SafeAreaProvider>;
  const view = await render(content());
  const refreshControl = () => screen.getByTestId('screen-scroll').props.refreshControl.props;
  await act(async () => { refreshControl().onRefresh(); });
  expect(refreshControl().refreshing).toBe(true);
  mockFocused = false;
  await view.rerender(content());
  expect(refreshControl().refreshing).toBe(false);
  mockFocused = true;
  await view.rerender(content());
  expect(refreshControl().refreshing).toBe(false);
  await act(async () => { refreshControl().onRefresh(); });
  expect(refreshControl().refreshing).toBe(true);
  await act(async () => { finishFirst(); });
  expect(refreshControl().refreshing).toBe(true);
  await act(async () => { finishSecond(); });
  expect(refreshControl().refreshing).toBe(false);
});

test('a refresh started elsewhere does not show a pull indicator on this screen', async () => {
  mockScreenHome.refreshing = true;
  await render(<SafeAreaProvider initialMetrics={metrics}><Screen><Text>Content</Text></Screen></SafeAreaProvider>);
  expect(screen.getByTestId('screen-scroll').props.refreshControl.props.refreshing).toBe(false);
});

test('tab focus recreates the iOS native refresh control even before refresh starts', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'ios');
  try {
    const content = () => <SafeAreaProvider initialMetrics={metrics}><Screen><Text>Content</Text></Screen></SafeAreaProvider>;
    const view = await render(content());
    const refreshControl = () => screen.getByTestId('screen-scroll').props.refreshControl;
    expect(refreshControl().key).toBe('focused');
    mockFocused = false;
    await view.rerender(content());
    expect(refreshControl().key).toBe('blurred');
    expect(refreshControl().props.refreshing).toBe(false);
    mockFocused = true;
    await view.rerender(content());
    expect(refreshControl().key).toBe('focused');
    expect(refreshControl().props.refreshing).toBe(false);
    expect(mockScreenHome.refresh).not.toHaveBeenCalled();
  } finally {
    platform.restore();
  }
});

test('a failed pull reports the error and stops the indicator', async () => {
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const error = new Error('Refresh failed');
  mockScreenHome.refresh.mockRejectedValueOnce(error);
  try {
    await render(<SafeAreaProvider initialMetrics={metrics}><Screen><Text>Content</Text></Screen></SafeAreaProvider>);
    await act(async () => { screen.getByTestId('screen-scroll').props.refreshControl.props.onRefresh(); });
    expect(screen.getByTestId('screen-scroll').props.refreshControl.props.refreshing).toBe(false);
    expect(warning).toHaveBeenCalledWith('Refresh failed.', error);
  } finally {
    warning.mockRestore();
  }
});

test.each([
  { left: 59, right: 0 },
  { left: 0, right: 59 },
])('screen and sheet respect landscape cutouts on either side: %o', async ({ left, right }) => {
  const landscape = { frame: { x: 0, y: 0, width: 844, height: 390 }, insets: { top: 0, bottom: 21, left, right } };
  const view = await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={landscape}>
        <Screen><Text>Content</Text></Screen>
        <Sheet visible title="Details" onClose={() => {}}><Text>Body</Text></Sheet>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  const topBar = StyleSheet.flatten(screen.getByTestId('screen-top-bar').props.style);
  expect(topBar.paddingLeft).toBe(left + 16);
  expect(topBar.paddingRight).toBe(right + 16);
  expect(screen.getByTestId('screen-scroll').props.contentContainerStyle).toEqual(expect.objectContaining({ paddingLeft: left + 16, paddingRight: right + 16 }));
  const panel = StyleSheet.flatten(screen.getByTestId('sheet-panel').props.style);
  expect(panel.paddingLeft).toBe(left + 20);
  expect(panel.paddingRight).toBe(right + 20);
  const modal = view.container.queryAll((instance) => instance.type === 'Modal')[0];
  expect(modal.props.supportedOrientations).toEqual(expect.arrayContaining(['portrait', 'landscape-left', 'landscape-right']));
});

test('server setup keeps its wordmark inside landscape safe areas', async () => {
  const landscape = { frame: { x: 0, y: 0, width: 844, height: 390 }, insets: { top: 0, bottom: 21, left: 59, right: 0 } };
  await render(<SafeAreaProvider initialMetrics={landscape}><AuthFlow /></SafeAreaProvider>);
  const style = StyleSheet.flatten(screen.getByTestId('auth-scroll').props.contentContainerStyle);
  expect(style.paddingLeft).toBe(83);
  expect(style.paddingRight).toBe(24);
});

test('the header follows safe-area changes when the device rotates', async () => {
  const content = (left: number, right: number) => (
    <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 21, left, right }}>
      <Screen><Text>Content</Text></Screen>
    </SafeAreaInsetsContext.Provider>
  );
  const view = await render(content(59, 0));
  expect(StyleSheet.flatten(screen.getByTestId('screen-top-bar').props.style).paddingLeft).toBe(75);
  await view.rerender(content(0, 59));
  const style = StyleSheet.flatten(screen.getByTestId('screen-top-bar').props.style);
  expect(style.paddingLeft).toBe(16);
  expect(style.paddingRight).toBe(75);
});

test('screens can hide realtime warnings without hiding offline warnings', async () => {
  mockScreenHome.realtimeDisconnected = true;
  const content = (showRealtime: boolean) => <SafeAreaProvider initialMetrics={metrics}><Screen showRealtime={showRealtime}><Text>Content</Text></Screen></SafeAreaProvider>;
  const view = await render(content(true));
  expect(screen.getByText('Live updates disconnected')).toBeTruthy();
  await view.rerender(content(false));
  expect(screen.queryByText('Live updates disconnected')).toBeNull();
  mockScreenHome.offline = true;
  await view.rerender(content(false));
  expect(screen.getByText('Offline')).toBeTruthy();
});

import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { ReactNode } from 'react';
import { AccessibilityInfo, Animated, StyleSheet } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { createGestureController, fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';

import AuthFlow from '@/app/(auth)/index';
import AutomationsScreen from '@/app/(tabs)/automations';
import DevicesScreen from '@/app/(tabs)/devices';
import HomeScreen from '@/app/(tabs)/index';
import MapScreen from '@/app/(tabs)/map';
import MoreScreen from '@/app/(tabs)/more';
import SettingsScreen from '@/app/settings';
import ProfileScreen from '@/app/profile';
import { FloorPlan } from '@/components/map/FloorPlan';
import { HnSwitch } from '@/components/ui/primitives';
import { ToastProvider } from '@/components/ui/Toast';
import { createDemoClient } from '@/demo/demoClient';
import { getMobileDashboardItems, pointInPolygon } from '@/shared/core';
import { HomeDataProvider } from '@/state/HomeDataProvider';
import { SessionProvider, useSession } from '@/state/SessionProvider';

declare module 'expect' {
  interface Matchers<R extends void | Promise<void>, T = unknown> {
    toHaveAnimatedStyle(this: Matchers<R, T>, style: Record<string, unknown>): R;
  }
}

const mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { setParams: jest.fn((params: Record<string, string>) => Object.assign(mockParams, params)), navigate: jest.fn(), push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams,
  useIsFocused: () => true,
}));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

function Gate({ children }: { children: ReactNode }) {
  const { status } = useSession();
  return status === 'ready' ? <>{children}</> : <AuthFlow />;
}

function SessionData({ children }: { children: ReactNode }) {
  const { profile, user } = useSession();
  return <HomeDataProvider key={`${profile?.id}:${user?.id}`}>{children}</HomeDataProvider>;
}

async function renderApp(children: ReactNode) {
  return render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={metrics}>
        <SessionProvider>
          <SessionData>
            <ToastProvider>
              <Gate>{children}</Gate>
            </ToastProvider>
          </SessionData>
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
}

async function enterDemoHome() {
  await fireEvent.press(await screen.findByText('Explore the demo home'));
}

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  Object.keys(mockParams).forEach((key) => delete mockParams[key]);
  jest.mocked(router.setParams).mockClear();
  (SecureStore as unknown as { __store: Map<string, string> }).__store.clear();
});

test('rejects unsafe server addresses inline before contacting a server', async () => {
  const fetchSpy = jest.spyOn(globalThis, 'fetch');
  await renderApp(<HomeScreen />);
  await fireEvent.changeText(await screen.findByLabelText('Server address'), 'https://user:secret@home.example.com');
  await fireEvent.press(screen.getByText('Continue'));
  expect(await screen.findByText('Remove credentials, query strings and fragments from the address.')).toBeTruthy();
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});

test('server setup gives practical local connection guidance', async () => {
  await renderApp(<HomeScreen />);
  expect(await screen.findByText(/connect to the same network as your server/i)).toBeTruthy();
  expect(screen.queryByText(/Expo Go/i)).toBeNull();
});

test('privacy and terms drafts are available before sign-in and browser errors are shown', async () => {
  const browser = jest.mocked(WebBrowser.openBrowserAsync);
  browser.mockClear();
  await renderApp(<HomeScreen />);
  await fireEvent.press(await screen.findByText('Privacy (draft)'));
  expect(browser).toHaveBeenCalledWith('https://www.homenavi.org/privacy');
  browser.mockRejectedValueOnce(new Error('Browser unavailable'));
  await fireEvent.press(screen.getByText('Terms (draft)'));
  expect(browser).toHaveBeenCalledWith('https://www.homenavi.org/terms');
  expect(await screen.findByText('The browser could not be opened.')).toBeTruthy();
});

test('privacy and terms drafts are accessible from settings in demo mode', async () => {
  const browser = jest.mocked(WebBrowser.openBrowserAsync);
  browser.mockClear();
  await renderApp(<SettingsScreen />);
  await enterDemoHome();
  await fireEvent.press(await screen.findByRole('button', { name: 'Privacy & terms' }));
  await fireEvent.press(await screen.findByText('Privacy information (draft)'));
  await fireEvent.press(screen.getByText('Terms information (draft)'));
  expect(browser).toHaveBeenNthCalledWith(1, 'https://www.homenavi.org/privacy');
  expect(browser).toHaveBeenNthCalledWith(2, 'https://www.homenavi.org/terms');
});

test('More navigates to native profile and settings', async () => {
  await renderApp(<MoreScreen />);
  await enterDemoHome();
  await fireEvent.press(await screen.findByText('Profile'));
  await fireEvent.press(screen.getByText('Settings'));
  await fireEvent.press(screen.getByText('People'));
  expect(router.push).toHaveBeenCalledWith('/profile');
  expect(router.push).toHaveBeenCalledWith('/settings');
  expect(router.push).toHaveBeenCalledWith('/people');
  expect(screen.queryByText('Home map')).toBeNull();
});

test('demo profile edits refresh the signed-in user', async () => {
  await renderApp(<ProfileScreen />);
  await enterDemoHome();
  await fireEvent.press(await screen.findByText('Edit profile'));
  await fireEvent.changeText(screen.getByLabelText('First name'), 'Sam');
  await fireEvent.press(screen.getByText('Save profile'));
  expect(await screen.findByText('Sam Demo')).toBeTruthy();
  expect(screen.getByText('Profile updated.')).toBeTruthy();
});

test('warns before selecting an unencrypted local server', async () => {
  const bootstrap = { schema: 'homenavi.mobile.bootstrap.v1', server: { id: 'local-home', api_version: '1' }, origin: { canonical_url: 'http://192.168.1.10:8080' }, auth: { password: { enabled: true }, mobile_session_mode: 'native-cookie' } };
  const validation = { schema: 'homenavi.mobile.validation.v1', server_id: 'local-home', ok: true, compatible: true };
  const fetchSpy = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(bootstrap) } as Response)
    .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(validation) } as Response);
  try {
    await renderApp(<HomeScreen />);
    await fireEvent.changeText(await screen.findByLabelText('Server address'), 'http://192.168.1.10:8080');
    await fireEvent.press(screen.getByText('Continue'));
    expect(await screen.findByText(/connection is unencrypted/)).toBeTruthy();
    expect(screen.getByText('Use this server')).toBeTruthy();
  } finally { fetchSpy.mockRestore(); }
});

test('demo home renders the shared dashboard model with a concise device summary', async () => {
  await renderApp(<HomeScreen />);
  await enterDemoHome();
  expect(await screen.findByText('Welcome back, Alex')).toBeTruthy();
  expect(await screen.findByText('2 on · 1 unavailable')).toBeTruthy();
  expect(await screen.findByText('Partly cloudy')).toBeTruthy();
  expect(screen.getAllByText('Living room lights').length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByLabelText('Edit dashboard'));
  expect(screen.getByLabelText('Done editing dashboard')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Done editing dashboard'));
  expect(screen.queryByText(/Controls are paused while editing/)).toBeNull();
});

test('demo device metadata and its tag catalog remain editable', async () => {
  const client = createDemoClient();
  const tags = await client.listErsTags();
  expect(tags.data.some((tag: { id: string }) => tag.id === 'media')).toBe(true);
  expect((await client.setErsDeviceTags('ers-speaker', [])).success).toBe(true);
  expect((await client.setErsDeviceTags('ers-speaker', ['media'])).success).toBe(true);
  expect((await client.patchErsDevice('ers-speaker', { name: 'Speaker renamed', room_id: null })).success).toBe(true);
  const device = (await client.listErsDevices()).data.find((item: { id: string }) => item.id === 'ers-speaker');
  expect(device).toMatchObject({ name: 'Speaker renamed', room_id: '', tags: [{ id: 'media' }] });
});

test('demo history respects range, ordering and limit for the selected device', async () => {
  const client = createDemoClient();
  const end = new Date(Date.now() + 1000).toISOString();
  const start = new Date(Date.now() - 3 * 3600000).toISOString();
  const result = await client.listStatePoints('zigbee/0x00124b0000000001', { from: start, to: end, limit: 2, order: 'desc' });
  expect(result.data.points).toHaveLength(2);
  expect(result.data.points[0].ts > result.data.points[1].ts).toBe(true);
  expect(result.data.points[0].payload.state).toMatchObject({ on: true, brightness: 190 });
  const empty = await client.listStatePoints('zigbee/0x00124b0000000001', { from: new Date(Date.now() + 3600000).toISOString() });
  expect(empty.data.points).toHaveLength(0);
});

test('demo dashboard gives its map and device content enough room without overlapping other widgets', async () => {
  const dashboard = await createDemoClient().getDashboard();
  for (const mode of ['1', '2', '3', '4']) {
    const items = getMobileDashboardItems(dashboard.data, mode);
    const devices = items.find((item) => item.instanceId === 'quick-1');
    const map = items.find((item) => item.instanceId === 'map-1');
    if (!devices || !map) throw new Error('Demo dashboard is missing a target widget.');
    expect(devices.height * 50 - 34).toBeGreaterThanOrEqual(284);
    expect(map.height * 50 - 34).toBeGreaterThanOrEqual(275);
    for (const [index, item] of items.entries()) {
      for (const other of items.slice(index + 1)) {
        const overlaps = item.x < other.x + other.width && other.x < item.x + item.width
          && item.y < other.y + other.height && other.y < item.y + item.height;
        expect(overlaps).toBe(false);
      }
    }
  }
});

test('map room selection updates the displayed devices', async () => {
  await renderApp(<MapScreen />);
  await enterDemoHome();
  expect(await screen.findByLabelText('Living room lamp, On, Living room')).toBeTruthy();
  await fireEvent(screen.getByTestId('map-viewport'), 'layout', { nativeEvent: { layout: { width: 358, height: 320 } } });
  await fireEvent.press(screen.getByRole('radio', { name: /Kitchen, 2 devices/ }));
  expect(await screen.findByLabelText('Kitchen pendant, Off, Kitchen')).toBeTruthy();
  expect(screen.queryByLabelText('Living room lamp, On, Living room')).toBeNull();
});

test('rooms without drawn geometry remain selectable', async () => {
  const rooms = [{ id: 'one', name: 'Study', geometry: [], devices: [], lightsOn: 0, temperature: null }];
  const select = jest.fn();
  await render(<FloorPlan rooms={rooms} selectedRoomId="one" onSelect={select} />);
  await fireEvent.press(screen.getByRole('radio', { name: 'Study, 0 devices' }));
  expect(select).toHaveBeenCalledWith('one');
});

test('zoomed-out device icons open controls and zooming reveals favorite fields', async () => {
  await renderApp(<MapScreen />);
  await enterDemoHome();
  await screen.findByText('Choose a room to see and control its devices.');
  await fireEvent(screen.getByTestId('map-viewport'), 'layout', { nativeEvent: { layout: { width: 358, height: 320 } } });
  const compact = screen.getByRole('button', { name: 'Open Living room lamp controls' });
  expect(StyleSheet.flatten(compact.props.style)).toMatchObject({ width: 44, height: 44 });
  expect(within(compact).queryByText('Brightness')).toBeNull();
  expect(screen.getByRole('button', { name: 'Open Living room speaker controls' }).props.accessibilityHint).toBe('Device is unavailable. Opens device details.');
  await act(async () => {
    fireGestureHandler(getByGestureTestId('map-pinch'), [
      { state: State.BEGAN, focalX: 220, focalY: 160, scale: 1 },
      { state: State.ACTIVE, focalX: 220, focalY: 160, scale: 1 },
      { state: State.ACTIVE, focalX: 220, focalY: 160, scale: 2.2 },
      { state: State.END, focalX: 220, focalY: 160, scale: 2.2 },
    ]);
  });
  const cluster = await screen.findByRole('button', { name: /nearby devices:.*Living room lamp/ });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 150)); });
  await fireEvent.press(cluster);
  const marker = screen.getByRole('button', { name: 'Open Living room lamp controls from nearby devices' });
  expect(within(marker).getByText('Brightness: 190')).toBeTruthy();
  expect(within(marker).getByText('Color Temp: 370 mired')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Close nearby devices'));
  await fireEvent(screen.getByTestId('map-viewport'), 'layout', { nativeEvent: { layout: { width: 350, height: 320 } } });
  expect(screen.getByRole('button', { name: /nearby devices:.*Living room lamp/ })).toBeTruthy();
  await act(async () => {
    fireGestureHandler(getByGestureTestId('map-pinch'), [
      { state: State.BEGAN, focalX: 179, focalY: 160, scale: 1 },
      { state: State.ACTIVE, focalX: 179, focalY: 160, scale: 1 },
      { state: State.ACTIVE, focalX: 179, focalY: 160, scale: 0.5 },
      { state: State.END, focalX: 179, focalY: 160, scale: 0.5 },
    ]);
  });
  await waitFor(() => expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Open Living room lamp controls' }).props.style)).toMatchObject({ width: 44, height: 44 }));
  expect(within(screen.getByRole('button', { name: 'Open Living room lamp controls' })).queryByText('Brightness')).toBeNull();
});

test('tapping a zoomed-out device icon selects its room and opens its controls', async () => {
  await renderApp(<MapScreen />);
  await enterDemoHome();
  await screen.findByText('Choose a room to see and control its devices.');
  await fireEvent(screen.getByTestId('map-viewport'), 'layout', { nativeEvent: { layout: { width: 358, height: 320 } } });
  await fireEvent.press(screen.getByRole('button', { name: 'Open Kitchen pendant controls' }));
  expect(await screen.findByRole('header', { name: 'Kitchen pendant' })).toBeTruthy();
  expect(screen.getByLabelText('Kitchen pendant Power')).toBeTruthy();
  await fireEvent(screen.getByRole('header', { name: 'Kitchen pendant' }), 'accessibilityAction', { nativeEvent: { actionName: 'dismiss' } });
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Kitchen, 2 devices' }).props.accessibilityState.checked).toBe(true));
});

test('only devices with finite map coordinates receive zoomed-out icons', async () => {
  const rooms = [{ id: 'room', name: 'Room', geometry: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], devices: [], lightsOn: 0, temperature: null }];
  const base = { roomId: 'room', availability: 'available', favoriteFields: [] };
  const devices = [
    { ...base, key: 'placed', name: 'Placed', mapPosition: { x: 0, y: 0 } },
    { ...base, key: 'missing', name: 'Missing', mapPosition: null },
    { ...base, key: 'invalid', name: 'Invalid', mapPosition: { x: NaN, y: 50 } },
  ];
  const selectRoom = jest.fn();
  const selectDevice = jest.fn();
  await render(<GestureHandlerRootView><FloorPlan rooms={rooms} devices={devices} onSelect={selectRoom} onSelectDevice={selectDevice} /></GestureHandlerRootView>);
  await fireEvent(screen.getByTestId('map-viewport'), 'layout', { nativeEvent: { layout: { width: 300, height: 300 } } });
  await fireEvent.press(screen.getByRole('button', { name: 'Open Placed controls' }));
  expect(selectDevice).toHaveBeenCalledWith(devices[0]);
  expect(screen.queryByRole('button', { name: 'Open Missing controls' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Open Invalid controls' })).toBeNull();
  await fireEvent.press(screen.getByRole('radio', { name: 'Room, 0 devices' }));
  expect(selectRoom).toHaveBeenCalledWith('room');
});

test('nearby device markers open a readable selectable list', async () => {
  const rooms = [{ id: 'room', name: 'Room', geometry: [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }], devices: [], lightsOn: 0, temperature: null }];
  const devices = [
    { key: 'one', name: 'Sensor one', roomId: 'room', availability: 'available', favoriteFields: [{ key: 'temperature', label: 'Temperature', displayValue: '21', unit: '°C' }], mapPosition: { x: 100, y: 100 } },
    { key: 'two', name: 'Sensor two', roomId: 'room', availability: 'available', favoriteFields: [], mapPosition: { x: 105, y: 105 } },
  ];
  const select = jest.fn();
  await render(<GestureHandlerRootView><FloorPlan rooms={rooms} devices={devices} selectedRoomId="room" onSelectDevice={select} /></GestureHandlerRootView>);
  await fireEvent(screen.getByTestId('map-viewport'), 'layout', { nativeEvent: { layout: { width: 300, height: 300 } } });
  await fireEvent.press(screen.getByRole('button', { name: /Show 2 nearby devices/ }));
  const row = screen.getByRole('button', { name: 'Open Sensor one controls from nearby devices' });
  expect(within(row).getByText('Temperature: 21 °C')).toBeTruthy();
  await fireEvent.press(row);
  expect(select).toHaveBeenCalledWith(devices[0]);
  expect(screen.queryByText('Nearby devices')).toBeNull();
  expect(screen.getByLabelText('Focus selected room')).toBeEnabled();
});

test('pinching the map does not accidentally open a device', async () => {
  const rooms = [{ id: 'room', name: 'Room', geometry: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], devices: [], lightsOn: 0, temperature: null }];
  const devices = [{ key: 'one', name: 'Lamp', roomId: 'room', availability: 'available', favoriteFields: [], mapPosition: { x: 30, y: 30 } }];
  const selectDevice = jest.fn();
  await render(<GestureHandlerRootView><FloorPlan rooms={rooms} devices={devices} onSelectDevice={selectDevice} /></GestureHandlerRootView>);
  await fireEvent(screen.getByTestId('map-viewport'), 'layout', { nativeEvent: { layout: { width: 300, height: 300 } } });
  jest.useFakeTimers();
  try {
    await act(async () => {
      fireGestureHandler(getByGestureTestId('map-pinch'), [
        { state: State.BEGAN, focalX: 150, focalY: 150, scale: 1 },
        { state: State.ACTIVE, focalX: 150, focalY: 150, scale: 1 },
        { state: State.ACTIVE, focalX: 150, focalY: 150, scale: 1.2 },
        { state: State.END, focalX: 150, focalY: 150, scale: 1.2 },
      ]);
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Open Lamp controls' }));
    expect(selectDevice).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(150); });
    await fireEvent.press(screen.getByRole('button', { name: 'Open Lamp controls' }));
    expect(selectDevice).toHaveBeenCalledWith(devices[0]);
  } finally { jest.useRealTimers(); }
});

test('zoomed-in cards keep only two favorites and open the device', async () => {
  const rooms = [{ id: 'room', name: 'Room', geometry: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], devices: [], lightsOn: 0, temperature: null }];
  const devices = [{ key: 'one', name: 'Lamp', roomId: 'room', availability: 'available', mapPosition: { x: 30, y: 30 }, favoriteFields: [
    { key: 'a', label: 'First', displayValue: '1', unit: '' },
    { key: 'b', label: 'Second', displayValue: '2', unit: '%' },
    { key: 'c', label: 'Third', displayValue: '3', unit: '' },
  ] }];
  const selectDevice = jest.fn();
  await render(<GestureHandlerRootView><FloorPlan rooms={rooms} devices={devices} onSelectDevice={selectDevice} /></GestureHandlerRootView>);
  await fireEvent(screen.getByTestId('map-viewport'), 'layout', { nativeEvent: { layout: { width: 300, height: 300 } } });
  jest.useFakeTimers();
  try {
    await act(async () => {
      fireGestureHandler(getByGestureTestId('map-pinch'), [
        { state: State.BEGAN, focalX: 150, focalY: 150, scale: 1 },
        { state: State.ACTIVE, focalX: 150, focalY: 150, scale: 1 },
        { state: State.ACTIVE, focalX: 150, focalY: 150, scale: 2.2 },
        { state: State.END, focalX: 150, focalY: 150, scale: 2.2 },
      ]);
      jest.advanceTimersByTime(150);
    });
    const marker = screen.getByRole('button', { name: 'Open Lamp controls' });
    expect(within(marker).getByText('First')).toBeTruthy();
    expect(within(marker).getByText('2 %')).toBeTruthy();
    expect(within(marker).queryByText('Third')).toBeNull();
    await fireEvent.press(marker);
    expect(selectDevice).toHaveBeenCalledWith(devices[0]);
  } finally { jest.useRealTimers(); }
});

test('room labels move away from a device location when space permits', async () => {
  const rooms = [{ id: 'room', name: 'Room', geometry: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: 0, y: 200 }], devices: [], lightsOn: 0, temperature: null }];
  const devices = [{ key: 'center', name: 'Center', roomId: 'room', availability: 'available', favoriteFields: [], mapPosition: { x: 100, y: 100 } }];
  await render(<GestureHandlerRootView><FloorPlan rooms={rooms} devices={devices} onSelect={() => {}} /></GestureHandlerRootView>);
  const viewport = screen.getByTestId('map-viewport');
  await fireEvent(viewport, 'layout', { nativeEvent: { layout: { width: 300, height: 300 } } });
  const height = StyleSheet.flatten(viewport.props.style).height;
  const label = StyleSheet.flatten(screen.getByRole('radio', { name: 'Room, 0 devices' }).props.style);
  if (typeof height !== 'number' || typeof label.left !== 'string' || typeof label.top !== 'string' || typeof label.width !== 'number') throw new Error('Missing room label layout.');
  const scale = Math.min(300 / 224, height / 224);
  const left = parseFloat(label.left) / 100 * 200 * scale;
  const top = parseFloat(label.top) / 100 * 200 * scale;
  const marker = 100 * scale;
  expect(left + label.width <= marker - 15 || left >= marker + 15 || top + 44 <= marker - 15 || top >= marker + 15).toBe(true);
});

test('relocated room labels remain inside an irregular room', async () => {
  const geometry = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 80 }, { x: 80, y: 80 }, { x: 80, y: 200 }, { x: 0, y: 200 }];
  const rooms = [{ id: 'room', name: 'Room', geometry, devices: [], lightsOn: 0, temperature: null }];
  const devices = [{ key: 'light', name: 'Light', roomId: 'room', availability: 'available', favoriteFields: [], mapPosition: { x: 100, y: 40 } }];
  await render(<GestureHandlerRootView><FloorPlan rooms={rooms} devices={devices} onSelect={() => {}} /></GestureHandlerRootView>);
  const viewport = screen.getByTestId('map-viewport');
  await fireEvent(viewport, 'layout', { nativeEvent: { layout: { width: 300, height: 300 } } });
  const height = StyleSheet.flatten(viewport.props.style).height;
  const label = StyleSheet.flatten(screen.getByRole('radio', { name: 'Room, 0 devices' }).props.style);
  if (typeof height !== 'number' || typeof label.left !== 'string' || typeof label.top !== 'string' || typeof label.width !== 'number') throw new Error('Missing room label layout.');
  const scale = Math.min(300 / 224, height / 224);
  const center = { x: parseFloat(label.left) / 100 * 200 + label.width / (2 * scale), y: parseFloat(label.top) / 100 * 200 + 22 / scale };
  expect(pointInPolygon(center, geometry)).toBe(true);
});

test('switch changes immediately without spring motion when Reduce Motion is enabled', async () => {
  const reduced = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const spring = jest.spyOn(Animated, 'spring');
  const result = await render(<HnSwitch value={false} onChange={() => {}} label="Test power" />);
  await act(async () => {});
  spring.mockClear();
  await result.rerender(<HnSwitch value onChange={() => {}} label="Test power" />);
  expect(spring).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Test power')).toBeChecked();
  spring.mockRestore();
  reduced.mockRestore();
});

test('device commands stay pending until the backend state confirms them', async () => {
  await renderApp(<DevicesScreen />);
  await enterDemoHome();
  const pendantSwitch = await screen.findByLabelText('Kitchen pendant power');
  expect(screen.getByLabelText('Living room speaker power')).toBeDisabled();
  await fireEvent.press(pendantSwitch);
  expect(await screen.findByText(/Updating…/)).toBeTruthy();
  await waitFor(() => expect(screen.getByLabelText('Kitchen pendant power')).toBeChecked(), { timeout: 5000 });
  expect(await screen.findByText('Kitchen pendant turned on')).toBeTruthy();
});

test('groups segment shows mixed and unavailable-aware summaries', async () => {
  mockParams.collection = 'groups';
  await renderApp(<DevicesScreen />);
  await enterDemoHome();
  expect(await screen.findAllByText(/1 of 2 on/)).toHaveLength(2);
  expect(screen.getByLabelText('Living room lights: 1 of 2 on').props.accessibilityState).toMatchObject({ checked: 'mixed' });
});

test.each([
  { initial: 'devices', translation: -90, expected: 'groups' },
  { initial: 'groups', translation: 90, expected: 'devices' },
])('swiping $initial changes to $expected and clears filters', async ({ initial, translation, expected }) => {
  mockParams.collection = initial;
  await renderApp(<DevicesScreen />);
  await enterDemoHome();
  const search = await screen.findByLabelText(`Search ${initial}`);
  await fireEvent.changeText(search, 'Kitchen');
  await act(async () => {
    fireGestureHandler(getByGestureTestId('devices-collection-swipe'), [
      { state: State.BEGAN, translationX: 0, translationY: 0 },
      { state: State.ACTIVE, translationX: translation, translationY: 2 },
      { state: State.END, translationX: translation, translationY: 2, velocityX: 0 },
    ]);
  });
  await waitFor(() => expect(router.setParams).toHaveBeenCalledWith({ collection: expected }));
  expect(search.props.value).toBe('');
});

test('collection swipes ignore short, vertical, cancelled and outward gestures', async () => {
  await renderApp(<DevicesScreen />);
  await enterDemoHome();
  await screen.findByLabelText('Search devices');
  for (const event of [
    { translationX: -35, translationY: 0, velocityX: -100, state: State.END },
    { translationX: -35, translationY: 0, velocityX: 700, state: State.END },
    { translationX: -90, translationY: 100, velocityX: -700, state: State.END },
    { translationX: -90, translationY: 0, velocityX: -700, state: State.CANCELLED },
    { translationX: 90, translationY: 0, velocityX: 700, state: State.END },
  ]) {
    await act(async () => {
      fireGestureHandler(getByGestureTestId('devices-collection-swipe'), [
        { state: State.BEGAN, translationX: 0, translationY: 0 },
        { ...event, state: State.ACTIVE },
        event,
      ]);
    });
  }
  expect(router.setParams).not.toHaveBeenCalled();
});

test('a short fast flick switches collections', async () => {
  await renderApp(<DevicesScreen />);
  await enterDemoHome();
  await screen.findByLabelText('Search devices');
  await act(async () => {
    fireGestureHandler(getByGestureTestId('devices-collection-swipe'), [
      { state: State.BEGAN, translationX: 0, translationY: 0 },
      { state: State.ACTIVE, translationX: -30, translationY: 1 },
      { state: State.END, translationX: -30, translationY: 1, velocityX: -800 },
    ]);
  });
  await waitFor(() => expect(router.setParams).toHaveBeenCalledWith({ collection: 'groups' }));
});

test('collection swipe yields to room scrolling and is disabled for search and sheets', async () => {
  await renderApp(<DevicesScreen />);
  await enterDemoHome();
  const search = await screen.findByLabelText('Search devices');
  const swipe = getByGestureTestId('devices-collection-swipe');
  if (!('gestureRelations' in swipe)) throw new Error('Expected the collection pan gesture.');
  expect(swipe.gestureRelations.waitFor).toContain(getByGestureTestId('devices-room-scroll').handlerTag);
  expect(swipe.gestureRelations.blocksHandlers).toHaveLength(1);
  await fireEvent(search, 'focus');
  expect(getByGestureTestId('devices-collection-swipe').config.enabled).toBe(false);
  await fireEvent(search, 'blur');
  await fireEvent.press(screen.getByRole('button', { name: 'Filters' }));
  expect(getByGestureTestId('devices-collection-swipe').config.enabled).toBe(false);
});

test('the offscreen collection is hidden from accessibility and cannot receive touches', async () => {
  await renderApp(<DevicesScreen />);
  await enterDemoHome();
  await screen.findByLabelText('Search devices');
  const hidden = screen.getByTestId('devices-collection-page-groups', { includeHiddenElements: true });
  expect(hidden.props.accessibilityElementsHidden).toBe(true);
  expect(hidden.props.importantForAccessibility).toBe('no-hide-descendants');
  expect(hidden.props.pointerEvents).toBe('none');
  expect(screen.queryByLabelText('Living room lights: 1 of 2 on')).toBeNull();
});

test('the collection pages follow the finger and spring back after cancellation', async () => {
  await renderApp(<DevicesScreen />);
  await enterDemoHome();
  await screen.findByLabelText('Search devices');
  await fireEvent(screen.getByTestId('devices-collection-viewport'), 'layout', { nativeEvent: { layout: { width: 300 } } });
  const gesture = createGestureController('devices-collection-swipe');
  await act(async () => {
    gesture.begin({ translationX: 0, translationY: 0 });
    gesture.activate({ translationX: -20, translationY: 0 });
  });
  expect(screen.getByTestId('devices-collection-page-devices')).toHaveAnimatedStyle({ transform: [{ translateX: -20 }, { translateY: 0 }] });
  await act(async () => {
    gesture.update({ translationX: -120, translationY: 0 });
  });
  expect(screen.getByTestId('devices-collection-page-devices')).toHaveAnimatedStyle({ transform: [{ translateX: -120 }, { translateY: 0 }] });
  const incoming = screen.getByTestId('devices-collection-page-groups', { includeHiddenElements: true }).props.jestAnimatedStyle.value.transform;
  expect(incoming[0].translateX).toBeCloseTo(212);
  expect(incoming[1].translateY).toBe(0);
  expect(router.setParams).not.toHaveBeenCalled();
  jest.useFakeTimers();
  try {
    await act(async () => {
      gesture.cancel({ translationX: -120, translationY: 0 });
      jest.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('devices-collection-page-devices')).toHaveAnimatedStyle({ transform: [{ translateX: 0 }, { translateY: 0 }] });
    expect(router.setParams).not.toHaveBeenCalled();
  } finally { jest.useRealTimers(); }
});

test('a shorter collection remains visible when swiping from deep in a long list', async () => {
  await renderApp(<DevicesScreen />);
  await enterDemoHome();
  await screen.findByLabelText('Search devices');
  await fireEvent(screen.getByTestId('devices-collection-viewport'), 'layout', { nativeEvent: { layout: { width: 300 } } });
  await fireEvent(screen.getByTestId('devices-collection-page-devices'), 'layout', { nativeEvent: { layout: { height: 900 } } });
  await fireEvent(screen.getByTestId('devices-collection-page-groups', { includeHiddenElements: true }), 'layout', { nativeEvent: { layout: { height: 300 } } });
  await fireEvent.scroll(screen.getByTestId('screen-scroll'), { nativeEvent: { contentOffset: { x: 0, y: 500 }, contentSize: { width: 300, height: 1500 }, layoutMeasurement: { width: 300, height: 700 } } });
  const gesture = createGestureController('devices-collection-swipe');
  await act(async () => {
    gesture.begin({ translationX: 0, translationY: 0 });
    gesture.activate({ translationX: -20, translationY: 0 });
    gesture.update({ translationX: -120, translationY: 0 });
  });
  const incoming = screen.getByTestId('devices-collection-page-groups', { includeHiddenElements: true }).props.jestAnimatedStyle.value.transform;
  expect(incoming[0].translateX).toBeCloseTo(212);
  expect(incoming[1].translateY).toBe(300);
  await act(async () => { gesture.cancel({ translationX: -120, translationY: 0 }); });
  expect(router.setParams).not.toHaveBeenCalled();
});

test('tapping a collection animates to its page', async () => {
  await renderApp(<DevicesScreen />);
  await enterDemoHome();
  await screen.findByLabelText('Search devices');
  await fireEvent(screen.getByTestId('devices-collection-viewport'), 'layout', { nativeEvent: { layout: { width: 300 } } });
  jest.useFakeTimers();
  try {
    await fireEvent.press(screen.getByRole('tab', { name: 'Groups' }));
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(router.setParams).toHaveBeenCalledWith({ collection: 'groups' });
    expect(screen.getByTestId('devices-collection-page-devices')).toHaveAnimatedStyle({ transform: [{ translateX: -332 }, { translateY: 0 }] });
  } finally { jest.useRealTimers(); }
});

test('Reduce Motion switches collections without a spring', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  await renderApp(<DevicesScreen />);
  await enterDemoHome();
  await screen.findByLabelText('Search devices');
  await act(async () => {});
  await fireEvent(screen.getByTestId('devices-collection-viewport'), 'layout', { nativeEvent: { layout: { width: 300 } } });
  const gesture = createGestureController('devices-collection-swipe');
  await act(async () => {
    gesture.begin({ translationX: 0, translationY: 0 });
    gesture.activate({ translationX: -20, translationY: 0 });
    gesture.update({ translationX: -90, translationY: 0 });
  });
  expect(screen.getByTestId('devices-collection-page-devices')).toHaveAnimatedStyle({ transform: [{ translateX: 0 }, { translateY: 0 }] });
  await act(async () => { gesture.end({ translationX: -90, translationY: 0, velocityX: -700 }); });
  await waitFor(() => expect(router.setParams).toHaveBeenCalledWith({ collection: 'groups' }));
  expect(screen.getByTestId('devices-collection-page-devices')).toHaveAnimatedStyle({ transform: [{ translateX: -332 }, { translateY: 0 }] });
});

test('automations only allow manual runs for enabled workflows with a manual trigger', async () => {
  await renderApp(<AutomationsScreen />);
  await enterDemoHome();
  await screen.findByText('Good morning');
  const runButtons = screen.getAllByRole('button').filter((button) => within(button).queryByText('Run now'));
  expect(runButtons.map((button) => button.props.accessibilityState?.disabled)).toEqual([false, true, true]);
  expect(runButtons[1].props.accessibilityHint).toBe('Requires an enabled automation with a manual trigger');
  await fireEvent.press(screen.getByText('Good morning'));
  await fireEvent.press(screen.getByText('View workflow'));
  expect(screen.getByLabelText('Manual trigger, node manual')).toBeTruthy();
  expect(screen.getByLabelText('Device command, node lights')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Back to automation'));
  expect(screen.getByText('View workflow')).toBeTruthy();
});

import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ReactNode } from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';

import AuthFlow from '@/app/(auth)/index';
import AutomationsScreen from '@/app/(tabs)/automations';
import DevicesScreen from '@/app/(tabs)/devices';
import HomeScreen from '@/app/(tabs)/index';
import MapScreen from '@/app/(tabs)/map';
import { responsiveColumnCount } from '@/components/ui/ResponsiveGrid';
import { ToastProvider } from '@/components/ui/Toast';
import { HomeDataProvider } from '@/state/HomeDataProvider';
import { SessionProvider, useSession } from '@/state/SessionProvider';

const mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { setParams: jest.fn((params: Record<string, string>) => Object.assign(mockParams, params)), navigate: jest.fn() },
  useLocalSearchParams: () => mockParams,
  useIsFocused: () => true,
}));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

function Content({ children }: { children: ReactNode }) {
  const { status, profile, user } = useSession();
  return <HomeDataProvider key={`${profile?.id}:${user?.id}`}><ToastProvider>{status === 'ready' ? children : <AuthFlow />}</ToastProvider></HomeDataProvider>;
}

async function openDemo(children: ReactNode) {
  await render(<GestureHandlerRootView><SafeAreaProvider initialMetrics={metrics}><SessionProvider><Content>{children}</Content></SessionProvider></SafeAreaProvider></GestureHandlerRootView>);
  await fireEvent.press(await screen.findByText('Explore the demo home'));
}

async function setWidth(id: string, width: number) {
  await fireEvent(await screen.findByTestId(id), 'layout', { nativeEvent: { layout: { width, height: 600, x: 0, y: 0 } } });
}

function widths(id: string) {
  return screen.getAllByTestId(`${id}-item`).map((cell) => StyleSheet.flatten(cell.props.style).width);
}

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  Object.keys(mockParams).forEach((key) => delete mockParams[key]);
  (SecureStore as unknown as { __store: Map<string, string> }).__store.clear();
});

test('column counts use available content width, including gaps and invalid measurements', () => {
  expect([0, NaN, 358, 691, 692, 1044, 2000].map(responsiveColumnCount)).toEqual([1, 1, 1, 1, 2, 3, 3]);
});

test.each([
  ['devices', <DevicesScreen key="devices" />, 'devices-grid', 'Living room lamp'],
  ['groups', <DevicesScreen key="groups" />, 'devices-grid', 'Living room lights'],
  ['automations', <AutomationsScreen key="automations" />, 'automations-grid', 'Good morning'],
  ['room devices', <MapScreen key="map" />, 'room-devices-grid', 'Living room lamp'],
])('%s adapt between portrait and tablet without losing content', async (collection, element, id, label) => {
  if (collection === 'groups') mockParams.collection = 'groups';
  await openDemo(element);
  await screen.findAllByText(label);
  await setWidth(id, 358);
  expect(widths(id).every((width) => width === '100%')).toBe(true);
  const count = widths(id).length;
  await setWidth(id, 812);
  expect(widths(id)).toEqual(Array(count).fill(400));
  await setWidth(id, 358);
  expect(widths(id)).toEqual(Array(count).fill('100%'));
});

test('wide dashboard preserves widget dimensions while editing', async () => {
  await openDemo(<HomeScreen />);
  await screen.findByText('Partly cloudy');
  await setWidth('dashboard-grid', 812);
  const count = widths('dashboard-grid').length;
  expect(count).toBeGreaterThan(1);
  const initialWidths = widths('dashboard-grid');
  await fireEvent.press(screen.getByLabelText('Edit dashboard'));
  expect(widths('dashboard-grid')).toEqual(initialWidths);
  const handles = screen.getAllByLabelText(/^Drag /).map((handle) => handle.props.accessibilityLabel);
  const firstTitle = handles[0].replace(/^Drag /, '');
  await fireEvent(screen.getByLabelText(`Drag ${firstTitle}`), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  expect(screen.getAllByLabelText(/^Drag /).map((handle) => handle.props.accessibilityLabel).slice(0, 2)).toEqual([handles[1], handles[0]]);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1000)); });
  await fireEvent.press(screen.getByLabelText('Done editing dashboard'));
  expect(widths('dashboard-grid').length).toBe(count);
  await fireEvent.press(screen.getByLabelText('Edit dashboard'));
  expect(screen.getAllByLabelText(/^Drag /).map((handle) => handle.props.accessibilityLabel).slice(0, 2)).toEqual([handles[1], handles[0]]);
});

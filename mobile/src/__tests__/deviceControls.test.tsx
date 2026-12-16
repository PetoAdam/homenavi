import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DeviceCard, DeviceSheet } from '@/components/devices/DeviceComponents';
import { router } from 'expo-router';
import { buildInventoryView } from '@/shared/core';

const mockSend = jest.fn();
jest.mock('@/state/HomeDataProvider', () => ({
  useHomeData: () => ({ commands: {}, offline: false, sendDeviceCommand: mockSend }),
}));
jest.mock('@/components/ui/Toast', () => ({ useToast: () => jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } };
const device = {
  key: 'demo/thermostat', commandDeviceId: 'demo/thermostat', name: 'Thermostat', roomName: 'Hall',
  power: 'not-supported', availability: 'available', protocol: 'demo',
  favoriteFields: [
    { key: 'one', label: 'First', displayValue: '1', unit: '' },
    { key: 'two', label: 'Second', displayValue: '2', unit: '' },
    { key: 'three', label: 'Third', displayValue: '3', unit: '' },
  ],
  raw: {
    state: { target: 20, a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9 },
    inputs: [{ id: 'target', property: 'target', type: 'number', label: 'Target' }],
  },
};

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  mockSend.mockClear();
  jest.mocked(router.push).mockClear();
});

test('device sheet opens the full history and advanced screens', async () => {
  const close = jest.fn();
  await render(<GestureHandlerRootView><SafeAreaProvider initialMetrics={metrics}><DeviceSheet device={device} onClose={close} /></SafeAreaProvider></GestureHandlerRootView>);
  await fireEvent.press(screen.getByText('Device history'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/device/[id]', params: { id: device.key, section: 'history' } });
  await fireEvent.press(screen.getByText('Advanced configuration'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/device/[id]', params: { id: device.key, section: 'advanced' } });
  expect(close).toHaveBeenCalledTimes(2);
});

test('compact cards display at most the first two favorites', async () => {
  await render(<DeviceCard device={device} onOpen={() => {}} />);
  expect(screen.getByText('First')).toBeTruthy();
  expect(screen.getByText('Second')).toBeTruthy();
  expect(screen.queryByText('Third')).toBeNull();
});

test('device sheet exposes unbounded numeric controls and all read-only fields', async () => {
  const close = jest.fn();
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={metrics}>
        <DeviceSheet device={device} onClose={close} />
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  await act(async () => {});
  expect(screen.queryByLabelText('Close Thermostat')).toBeNull();
  expect(screen.getByText('i')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Target'), 'invalid');
  await fireEvent.press(screen.getByLabelText('Set Target'));
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(mockSend).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Target'), '21.5');
  await fireEvent.press(screen.getByLabelText('Set Target'));
  expect(mockSend).toHaveBeenCalledWith(device, { state: { target: 21.5 } });
  await fireEvent.press(screen.getByLabelText('Close'));
  expect(close).toHaveBeenCalledTimes(1);
});

test('device sheet honors configured checkbox and progress presentations', async () => {
  const raw = buildInventoryView({
    ersDevices: [{ id: 'ers-1', hdp_external_ids: ['demo/thermostat'], meta: { presentation: { controls: { on: 'checkbox' }, displays: { humidity: 'progress' } } } }],
    realtimeDevices: [{ id: 'demo/thermostat', state: { on: true, humidity: 45 }, inputs: [{ id: 'on', property: 'on', type: 'toggle', label: 'Power' }], capabilities: [{ id: 'humidity', property: 'humidity', value_type: 'number', range: { min: 0, max: 100 }, unit: '%' }] }],
    rooms: [], ersGroups: [],
  }).devices[0];
  const presented = {
    ...device,
    raw,
  };
  await render(<GestureHandlerRootView><SafeAreaProvider initialMetrics={metrics}><DeviceSheet device={presented} onClose={jest.fn()} /></SafeAreaProvider></GestureHandlerRootView>);
  expect(screen.getByRole('checkbox', { name: 'Thermostat Power' })).toBeTruthy();
  expect(screen.getByLabelText('humidity: 45 %')).toBeTruthy();
});

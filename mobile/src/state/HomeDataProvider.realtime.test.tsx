import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppState, Pressable, Text, View } from 'react-native';

import { createDemoClient } from '@/demo/demoClient';
import { HomeDataProvider, useHomeData } from './HomeDataProvider';

type MessageHandler = (message: { topic: string; payloadString: string }) => void;
const mockHandlers = new Map<string, MessageHandler>();
const mockDispose = jest.fn();
const mockSend = jest.fn<(id: string, payload: any) => Promise<any>>();
let mockSession: any;
jest.mock('@/state/SessionProvider', () => ({ useSession: () => mockSession }));
jest.mock('@/shared/core', () => {
  const actual = jest.requireActual<typeof import('@/shared/core')>('@/shared/core');
  return {
    ...actual,
    SharedMqttConnection: class {
      onStatus(callback: (status: { connected: boolean; status: string }) => void) {
        callback({ connected: true, status: 'connected' });
        return () => {};
      }
      subscribe(filter: string, handler: MessageHandler) {
        mockHandlers.set(filter, handler);
        return () => { mockHandlers.delete(filter); };
      }
      dispose() { mockDispose(); }
    },
  };
});

function Probe() {
  const home = useHomeData();
  const device = home.devices.find((item) => item.name === 'Kitchen pendant');
  return <View>
    <Text testID="power">{device?.power || 'missing'}</Text>
    <Text testID="command">{device ? home.commands[device.key]?.status || 'idle' : 'missing'}</Text>
    <Pressable accessibilityLabel="Turn on" onPress={() => { void home.sendDeviceCommand(device, { state: { on: true } }); }} />
  </View>;
}

let originalAppState: PropertyDescriptor;
beforeEach(() => {
  const descriptor = Object.getOwnPropertyDescriptor(AppState, 'currentState');
  if (!descriptor) throw new Error('App state mock unavailable.');
  originalAppState = descriptor;
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  mockHandlers.clear(); mockDispose.mockClear(); mockSend.mockReset();
  mockSend.mockResolvedValue({ success: true, status: 202, data: { status: 'queued' } });
  const demo = createDemoClient();
  mockSession = { status: 'ready', client: { ...demo, baseUrl: 'https://home.example', sendDeviceCommand: mockSend }, markUnauthorized: jest.fn(), retry: jest.fn(), offlineCache: null, getSessionEpoch: () => 0 };
});
afterEach(() => { Object.defineProperty(AppState, 'currentState', originalAppState); });

test('confirms commands from shared MQTT state events without polling', async () => {
  const view = await render(<HomeDataProvider><Probe /></HomeDataProvider>);
  await waitFor(() => expect(mockHandlers.size).toBe(4));
  await waitFor(() => expect(screen.getByTestId('power')).toHaveTextContent('off'));
  await fireEvent.press(screen.getByLabelText('Turn on'));
  await waitFor(() => expect(screen.getByTestId('command')).toHaveTextContent('queued'));
  const id = mockSend.mock.calls[0][0];
  const handler = mockHandlers.get('homenavi/hdp/device/state/#');
  if (!handler) throw new Error('State subscription missing.');
  await act(async () => handler({ topic: `homenavi/hdp/device/state/${id}`, payloadString: JSON.stringify({ device_id: id, state: { on: true }, ts: Date.now() + 1000 }) }));
  await waitFor(() => expect(screen.getByTestId('power')).toHaveTextContent('on'));
  expect(screen.getByTestId('command')).toHaveTextContent('confirmed');
  await view.unmount();
  expect(mockDispose).toHaveBeenCalledTimes(1);
});

test('surfaces a rejected MQTT command result', async () => {
  await render(<HomeDataProvider><Probe /></HomeDataProvider>);
  await waitFor(() => expect(mockHandlers.size).toBe(4));
  await waitFor(() => expect(screen.getByTestId('power')).toHaveTextContent('off'));
  await fireEvent.press(screen.getByLabelText('Turn on'));
  await waitFor(() => expect(screen.getByTestId('command')).toHaveTextContent('queued'));
  const [id, payload] = mockSend.mock.calls[0];
  const handler = mockHandlers.get('homenavi/hdp/device/command_result/#');
  if (!handler) throw new Error('Command subscription missing.');
  await act(async () => handler({ topic: `homenavi/hdp/device/command_result/${id}`, payloadString: JSON.stringify({ device_id: id, corr: payload.correlation_id, status: 'rejected', success: false }) }));
  expect(screen.getByTestId('command')).toHaveTextContent('failed');
  expect(screen.getByTestId('power')).toHaveTextContent('off');
});

test('does not periodically poll the device list while connected', async () => {
  const listDevices = jest.spyOn(mockSession.client, 'listDevices');
  await render(<HomeDataProvider><Probe /></HomeDataProvider>);
  await waitFor(() => expect(mockHandlers.size).toBe(4));
  await waitFor(() => expect(screen.getByTestId('power')).toHaveTextContent('off'));
  const initialCalls = listDevices.mock.calls.length;
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5200)); });
  expect(listDevices).toHaveBeenCalledTimes(initialCalls);
}, 10000);

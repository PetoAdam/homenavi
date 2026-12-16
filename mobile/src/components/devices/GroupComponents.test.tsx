import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { GroupSheet } from './GroupComponents';
import { toMobileGroup } from '@/shared/core';

const mockSend = jest.fn<(_device: any, _payload: any) => Promise<boolean>>();
const mockGroupPower = jest.fn<(_group: any, _on: boolean) => Promise<{ ok: number; failed: number }>>();
const mockHome = { commands: {}, offline: false, sendDeviceCommand: mockSend, sendGroupPower: mockGroupPower };
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => mockHome }));
jest.mock('@/components/ui/Toast', () => ({ useToast: () => jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
function makeGroup(first = 20, second = 80, online = true) {
  const inputs = [
    { id: 'on', type: 'toggle', property: 'on', label: 'Power' },
    { id: 'brightness', type: 'slider', property: 'brightness', label: 'Brightness', range: { min: 0, max: 100, step: 5, except: [50] } },
  ];
  return toMobileGroup({ id: 'lights', name: 'Lights', devices: [
    { id: 'zigbee/a', hdpId: 'zigbee/a', ersId: 'a', online: true, state: { on: true, brightness: first }, inputs },
    { id: 'zigbee/b', hdpId: 'zigbee/b', ersId: 'b', online, state: { on: true, brightness: second }, inputs },
  ] });
}
async function show(group: any) {
  await render(<GestureHandlerRootView><SafeAreaProvider initialMetrics={metrics}><GroupSheet group={group} onClose={jest.fn()} /></SafeAreaProvider></GestureHandlerRootView>);
}

beforeEach(() => {
  mockHome.offline = false;
  mockHome.commands = {};
  mockSend.mockReset().mockResolvedValue(true);
  mockGroupPower.mockReset().mockResolvedValue({ ok: 2, failed: 0 });
});

test('shows mixed shared controls and reports partial command failures', async () => {
  mockSend.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await show(makeGroup());
  expect(screen.getByText('Shared controls')).toBeTruthy();
  expect(screen.getByText('Mixed')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Decrease Brightness'));
  await waitFor(() => expect(mockSend).toHaveBeenCalledTimes(2));
  expect(mockSend.mock.calls[0][1]).toEqual({ state: { brightness: 15, on: true } });
  expect(await screen.findByText('1 confirmed · 1 failed or unconfirmed.')).toBeTruthy();
});

test('skips excluded values when stepping a shared control', async () => {
  await show(makeGroup(55, 70));
  await fireEvent.press(screen.getByLabelText('Decrease Brightness'));
  await waitFor(() => expect(mockSend).toHaveBeenCalledTimes(2));
  expect(mockSend.mock.calls[0][1]).toEqual({ state: { brightness: 45, on: true } });
});

test('skips unavailable members', async () => {
  await show(makeGroup(20, 80, false));
  await fireEvent.press(screen.getByLabelText('Decrease Brightness'));
  await waitFor(() => expect(mockSend).toHaveBeenCalledTimes(1));
  expect(await screen.findByText('1 confirmed · 1 unavailable.')).toBeTruthy();
});

test('disables shared controls offline', async () => {
  mockHome.offline = true;
  await show(makeGroup());
  expect(screen.getByLabelText('Decrease Brightness').props.accessibilityState.disabled).toBe(true);
  expect(mockSend).not.toHaveBeenCalled();
});

test('supports shared enum and secondary switch capabilities', async () => {
  const inputs = [
    { id: 'on', type: 'toggle', property: 'on', label: 'Power' },
    { id: 'fan', type: 'toggle', property: 'fan', label: 'Fan' },
    { id: 'mode', type: 'select', property: 'mode', label: 'Mode', options: [{ value: 'eco', label: 'Eco' }, { value: 'boost', label: 'Boost' }] },
  ];
  const group = toMobileGroup({ id: 'climate', name: 'Climate', devices: ['a', 'b'].map((id) => ({
    id: `test/${id}`, hdpId: `test/${id}`, ersId: id, online: true, state: { on: true, fan: false, mode: 'eco' }, inputs,
  })) });
  await show(group);
  await fireEvent.press(screen.getByText('Boost'));
  await waitFor(() => expect(mockSend).toHaveBeenCalledTimes(2));
  expect(mockSend.mock.calls[0][1]).toEqual({ state: { mode: 'boost' } });
  await screen.findByText('2 confirmed.');
  mockSend.mockClear();
  await fireEvent.press(screen.getByRole('switch', { name: 'Climate Fan' }));
  await waitFor(() => expect(mockSend).toHaveBeenCalledTimes(2));
  expect(mockSend.mock.calls[0][1]).toEqual({ state: { fan: true } });
});

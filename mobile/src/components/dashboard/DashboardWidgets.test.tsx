import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { DashboardWidget } from './DashboardWidgets';
import { IntegrationWidget } from './IntegrationWidget';
import { MapWidget } from './MapWidget';
import { WeatherWidget } from './WeatherWidget';
import { WidgetSettingsSheet } from './WidgetSettings';
import { ControlRow } from '@/components/devices/DeviceComponents';
import { STEP_DEBOUNCE_MS } from '@/shared/core';

const mockNavigate = jest.fn();
const mockWeather = jest.fn(async (_settings: any): Promise<any> => ({
  city: 'Paris', current: { temp_c: 20, hi_c: 22, lo_c: 10, desc: 'Cloudy', icon: 'cloud' },
  daily: [{ hour: 15, temp_c: 21, icon: 'sun' }], weekly: [{ day: 'Monday', temp_c: 18, icon: 'rain' }],
}));
const mockGroupPower = jest.fn(async (_group: any, _on: boolean) => ({ ok: 1, failed: 0 }));
const mockDeviceCommand = jest.fn(async (_device: any, _payload: any) => true);
const mockListStatePoints = jest.fn(async (_id: string, _params?: any): Promise<any> => ({ success: true, data: { points: [] } }));
const mockHome = { getWeather: mockWeather, offline: false, loading: false, rooms: [] as any[], devices: [] as any[], groups: [] as any[], automations: [] as any[], widgetCatalog: [] as any[], commands: {} as Record<string, any>, sendGroupPower: mockGroupPower, sendDeviceCommand: mockDeviceCommand };
const mockSession = { profile: { baseUrl: 'https://home.example', demo: false }, client: { listStatePoints: mockListStatePoints } };
jest.mock('expo-router', () => ({ router: { navigate: (path: string) => mockNavigate(path) } }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({})) }));
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => mockHome }));
jest.mock('@/state/SessionProvider', () => ({ useSession: () => mockSession }));
jest.mock('@/components/ui/Sheet', () => ({
  Sheet: ({ visible, children }: any) => visible ? children : null,
}));

beforeEach(() => {
  mockHome.offline = false;
  mockHome.rooms = [];
  mockHome.devices = [];
  mockHome.groups = [];
  mockHome.commands = {};
  mockHome.widgetCatalog = [];
  mockSession.profile = { baseUrl: 'https://home.example', demo: false };
  mockWeather.mockClear();
  mockGroupPower.mockClear();
  mockDeviceCommand.mockClear();
  mockListStatePoints.mockReset();
  mockListStatePoints.mockResolvedValue({ success: true, data: { points: [] } });
  mockNavigate.mockClear();
  jest.mocked(WebBrowser.openBrowserAsync).mockClear();
});

test('weather details use actual forecast and retain it offline', async () => {
  const view = await render(<WeatherWidget settings={{ city: 'Paris', unit: 'f' }} />);
  await waitFor(() => expect(screen.getByText('Cloudy')).toBeTruthy());
  await fireEvent.press(screen.getByLabelText('Open weather details'));
  expect(screen.queryByText('Close weather')).toBeNull();
  expect(screen.getAllByText('68°F').length).toBeGreaterThan(0);
  expect(screen.getByText('Monday')).toBeTruthy();
  expect(screen.getAllByText('15:00').length).toBeGreaterThan(0);
  mockHome.offline = true;
  await view.rerender(<WeatherWidget settings={{ city: 'Paris', unit: 'f' }} />);
  expect(screen.getByText('Offline · showing last known weather')).toBeTruthy();
  expect(mockWeather).toHaveBeenCalledTimes(1);
});

test('weather detail presents all available hours and daily temperatures', async () => {
  mockWeather.mockResolvedValueOnce({
    city: 'Paris',
    current: { temp_c: 20, hi_c: 22, lo_c: 10, desc: 'Cloudy', icon: 'cloud' },
    daily: Array.from({ length: 24 }, (_, hour) => ({ hour, temp_c: hour, icon: 'sun' })),
    weekly: [{ day: 'Monday', temp_c: 18, icon: 'rain' }, { day: 'Tuesday', temp_c: 19, icon: 'sun' }],
  });
  await render(<WeatherWidget settings={{ city: 'Paris' }} />);
  await waitFor(() => expect(screen.getByText('Cloudy')).toBeTruthy());
  await fireEvent.press(screen.getByLabelText('Open weather details'));
  expect(screen.getByText('23:00')).toBeTruthy();
  expect(screen.getByText('Monday')).toBeTruthy();
  expect(screen.getByText('Tuesday')).toBeTruthy();
  expect(screen.getByText('18°C')).toBeTruthy();
});

test('widget settings icon opens settings and keeps a 44-point target', async () => {
  const save = jest.fn(async (_id: string, _settings: Record<string, unknown>) => ({ ok: true }));
  await render(<DashboardWidget item={{ instanceId: 'weather-1', widgetType: 'homenavi.weather', settings: { city: 'Paris' } }} editing={false} onSaveSettings={save} />);
  const button = screen.getByLabelText('Weather settings');
  expect(StyleSheet.flatten(button.props.style)).toEqual(expect.objectContaining({ width: 44, height: 44 }));
  expect(screen.queryByText('Widget settings')).toBeNull();
  await fireEvent.press(button);
  expect(screen.getByLabelText('Weather city')).toBeTruthy();
  expect(screen.queryByText('Close settings')).toBeNull();
});

test('widget settings icon is disabled offline', async () => {
  mockHome.offline = true;
  await render(<DashboardWidget item={{ instanceId: 'weather-1', widgetType: 'homenavi.weather', settings: { city: 'Paris' } }} editing={false} />);
  const button = screen.getByLabelText('Weather settings');
  expect(button.props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(button);
  expect(screen.queryByLabelText('Weather city')).toBeNull();
});

test('weather without cached data explains offline unavailability', async () => {
  mockHome.offline = true;
  await render(<WeatherWidget settings={{ city: 'Paris' }} />);
  await fireEvent.press(screen.getByLabelText('Open weather details'));
  expect(screen.getAllByText('Weather is unavailable offline.').length).toBeGreaterThan(0);
  expect(mockWeather).not.toHaveBeenCalled();
});

test('weather surfaces service errors without a fabricated forecast', async () => {
  mockWeather.mockResolvedValueOnce({ error: 'Weather service unavailable' });
  await render(<WeatherWidget settings={{ city: 'Paris' }} />);
  await waitFor(() => expect(screen.getByText('Weather service unavailable')).toBeTruthy());
  await fireEvent.press(screen.getByLabelText('Open weather details'));
  expect(screen.getAllByText('Weather service unavailable').length).toBeGreaterThan(0);
  expect(screen.queryByText('Next 7 days')).toBeNull();
});

test('weather settings preserve unrelated fields and replace old coordinates for a new city', async () => {
  const save = jest.fn(async (_id: string, _settings: Record<string, unknown>) => ({ ok: true }));
  const close = jest.fn();
  await render(<WidgetSettingsSheet visible onClose={close} instanceId="weather-1" widgetType="homenavi.weather" settings={{ city: 'Paris', lat: 1, lon: 2, location_name: 'Paris', unit: 'c', custom: 3 }} onSaveSettings={save} />);
  await fireEvent.changeText(screen.getByLabelText('Weather city'), 'London');
  await fireEvent.press(screen.getByText('Fahrenheit'));
  await fireEvent.press(screen.getByText('Save settings'));
  expect(save).toHaveBeenCalledWith('weather-1', { city: 'London', unit: 'f', custom: 3 });
  expect(close).toHaveBeenCalledTimes(1);
});

test('conflicts prevent resaving stale settings until reopened', async () => {
  const save = jest.fn(async (_id: string, _settings: Record<string, unknown>) => ({ ok: false, conflict: true, error: 'Dashboard changed' }));
  await render(<WidgetSettingsSheet visible onClose={() => {}} instanceId="weather-1" widgetType="homenavi.weather" settings={{ city: 'Paris' }} onSaveSettings={save} />);
  await fireEvent.press(screen.getByText('Save settings'));
  expect(screen.getByRole('alert')).toHaveTextContent('Dashboard changed');
  expect(screen.getByRole('button', { name: 'Save settings' }).props.accessibilityState.disabled).toBe(true);
});

test('settings cannot save when offline', async () => {
  mockHome.offline = true;
  const save = jest.fn(async (_id: string, _settings: Record<string, unknown>) => ({ ok: true }));
  await render(<WidgetSettingsSheet visible onClose={() => {}} instanceId="weather-1" widgetType="homenavi.weather" settings={{ city: 'Paris' }} onSaveSettings={save} />);
  expect(screen.getByText('Settings cannot be saved while offline.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Save settings'));
  expect(save).not.toHaveBeenCalled();
});

test('graph settings select a device and replace a legacy metric', async () => {
  mockHome.devices = [{ key: 'lamp', ersId: 'ers-1', name: 'Lamp' }];
  const save = jest.fn(async (_id: string, _settings: Record<string, unknown>) => ({ ok: true }));
  await render(<WidgetSettingsSheet visible onClose={() => {}} instanceId="graph-1" widgetType="homenavi.device.graph" settings={{ metric: 'old', title: 'Graph' }} onSaveSettings={save} />);
  await fireEvent.press(screen.getByText('Lamp'));
  await fireEvent.changeText(screen.getByLabelText('Metric key'), 'temperature');
  await fireEvent.press(screen.getByText('Save settings'));
  expect(save).toHaveBeenCalledWith('graph-1', { device_id: 'ers-1', metric_key: 'temperature', title: 'Graph' });
});

const thermostat = {
  key: 'thermostat', ersId: 'ers-thermostat', hdpId: 'hdp-thermostat', name: 'Thermostat', availability: 'available', power: 'not-supported',
  raw: {
    id: 'hdp-thermostat',
    state: { target_temperature: 20, temperature: 19.5, humidity: 45 },
    inputs: [{ id: 'target_temperature', property: 'target_temperature', type: 'number', label: 'Target temperature', range: { min: 10, max: 30, step: 0.5 } }],
    capabilities: [{ id: 'temperature', property: 'temperature', value_type: 'number', unit: '°C' }, { id: 'humidity', property: 'humidity', value_type: 'number', unit: '%' }],
  },
};

test('rapid mobile stepper presses show a preview and send one final value', async () => {
  jest.useFakeTimers();
  const commit = jest.fn<(_control: unknown, _value: unknown) => void>();
  try {
    const control = { id: 'target', label: 'Target', kind: 'stepper', value: 20, min: 5, max: 35, step: 0.5, options: [] };
    const view = await render(<ControlRow device={thermostat} control={control} disabled={false} onCommit={commit} />);
    await fireEvent.press(screen.getByLabelText('Increase Target'));
    await act(async () => { jest.advanceTimersByTime(250); });
    await fireEvent.press(screen.getByLabelText('Increase Target'));
    expect(screen.getAllByText('21').length).toBeGreaterThan(0);
    await act(async () => { jest.advanceTimersByTime(STEP_DEBOUNCE_MS - 1); });
    expect(commit).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(control, 21);
    await view.unmount();
  } finally {
    jest.useRealTimers();
  }
});

test('different numeric controls wait for an in-flight command instead of dropping an adjustment', async () => {
  jest.useFakeTimers();
  const sent = jest.fn<(_control: string, _value: number) => void>();
  let finish!: () => void;
  const confirmation = new Promise<void>((resolve) => { finish = resolve; });
  let busy = false;
  function Controls() {
    const [disabled, setDisabled] = useState(false);
    const commit = async (control: any, value: number) => {
      if (busy) throw new Error('Command already in flight');
      busy = true;
      setDisabled(true);
      sent(control.id, value);
      await confirmation;
      busy = false;
      setDisabled(false);
    };
    const control = (id: string) => ({ id, label: id, kind: 'stepper', value: 20, min: 5, max: 35, step: 0.5, options: [] });
    return <View><ControlRow device={thermostat} control={control('First')} disabled={disabled} onCommit={commit} /><ControlRow device={thermostat} control={control('Second')} disabled={disabled} onCommit={commit} /></View>;
  }
  try {
    const view = await render(<Controls />);
    await fireEvent.press(screen.getByLabelText('Increase First'));
    await fireEvent.press(screen.getByLabelText('Increase Second'));
    await act(async () => { jest.advanceTimersByTime(STEP_DEBOUNCE_MS); });
    expect(sent).toHaveBeenCalledTimes(1);
    await act(async () => { finish(); });
    expect(sent).toHaveBeenCalledTimes(2);
    expect(sent).toHaveBeenLastCalledWith('Second', 20.5);
    await view.unmount();
  } finally {
    jest.useRealTimers();
  }
});

test('mobile steps use exact decimal values and skip excluded values', async () => {
  jest.useFakeTimers();
  const commit = jest.fn<(_control: unknown, _value: unknown) => void>();
  try {
    const control = { id: 'target', label: 'Target', kind: 'stepper', value: 0.2, min: 0, max: 1, step: 0.1, options: [], raw: { range: { except: [0.3] } } };
    const view = await render(<ControlRow device={thermostat} control={control} disabled={false} onCommit={commit} />);
    await fireEvent.press(screen.getByLabelText('Increase Target'));
    await fireEvent.press(screen.getByLabelText('Increase Target'));
    await act(async () => { jest.advanceTimersByTime(STEP_DEBOUNCE_MS); });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(control, 0.5);
    await view.unmount();
  } finally {
    jest.useRealTimers();
  }
});

test('single device widget displays selected fields and sends thermostat commands', async () => {
  mockHome.devices = [thermostat];
  const item = { instanceId: 'device-1', widgetType: 'homenavi.device', settings: { device_id: 'ers-thermostat', controls: ['target_temperature'], fields: ['temperature', 'missing'] } };
  const view = await render(<DashboardWidget item={item} editing={false} />);
  expect(screen.getByText('19.5 °C')).toBeTruthy();
  expect(screen.getByText('—')).toBeTruthy();
  expect(screen.queryByText('humidity')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Increase Target temperature'));
  await waitFor(() => expect(mockDeviceCommand).toHaveBeenCalledWith(thermostat, { state: { target_temperature: 20.5 } }));
  mockHome.offline = true;
  await view.rerender(<DashboardWidget item={item} editing={false} />);
  mockDeviceCommand.mockClear();
  await fireEvent.press(screen.getByLabelText('Increase Target temperature'));
  expect(mockDeviceCommand).not.toHaveBeenCalled();
});

test('single device settings edit selected controls and fields without losing unavailable choices', async () => {
  mockHome.devices = [thermostat];
  const save = jest.fn(async (_id: string, _settings: Record<string, unknown>) => ({ ok: true }));
  await render(<WidgetSettingsSheet visible onClose={() => {}} instanceId="device-1" widgetType="homenavi.device" settings={{ device_id: 'hdp-thermostat', controls: ['target_temperature', 'old-control'], fields: ['temperature', 'old-field'], custom: 1 }} onSaveSettings={save} />);
  expect(screen.getByRole('checkbox', { name: /Control: Target temperature/ }).props.accessibilityState.checked).toBe(true);
  await fireEvent.press(screen.getByText('Control: Target temperature'));
  await fireEvent.press(screen.getByText('State: humidity'));
  await fireEvent.press(screen.getByText('Save settings'));
  expect(save).toHaveBeenCalledWith('device-1', { device_id: 'hdp-thermostat', controls: ['old-control'], fields: ['temperature', 'old-field', 'humidity'], custom: 1 });
});

test('single device widget honors empty controls and refreshes selected state', async () => {
  mockHome.devices = [thermostat];
  const item = { instanceId: 'device-1', widgetType: 'homenavi.device', settings: { device_id: 'ers-thermostat', controls: [], fields: ['temperature'] } };
  const view = await render(<DashboardWidget item={item} editing={false} />);
  expect(screen.queryByLabelText('Increase Target temperature')).toBeNull();
  expect(screen.getByText('19.5 °C')).toBeTruthy();
  mockHome.devices = [{ ...thermostat, raw: { ...thermostat.raw, state: { ...thermostat.raw.state, temperature: 21 } } }];
  await view.rerender(<DashboardWidget item={item} editing={false} />);
  expect(screen.getByText('21 °C')).toBeTruthy();
  await view.rerender(<DashboardWidget item={{ ...item, settings: { device_id: 'ers-thermostat' } }} editing={false} />);
  expect(screen.getByLabelText('Increase Target temperature')).toBeTruthy();
});

test('a powered-off thermostat can still adjust its configured target', async () => {
  const poweredOff = { ...thermostat, power: 'off' };
  mockHome.devices = [poweredOff];
  await render(<DashboardWidget item={{ instanceId: 'device-1', widgetType: 'homenavi.device', settings: { device_id: 'ers-thermostat', controls: ['target_temperature'] } }} editing={false} />);
  await fireEvent.press(screen.getByLabelText('Increase Target temperature'));
  await waitFor(() => expect(mockDeviceCommand).toHaveBeenCalledWith(poweredOff, { state: { target_temperature: 20.5 } }));
});

test('capability-only controls honor saved keys and surface command errors', async () => {
  const device = {
    ...thermostat,
    raw: { state: { target: 20 }, capabilities: [{ id: 'target', property: 'target', name: 'Target', value_type: 'number', access: { write: true }, range: { min: 10, max: 30, step: 1 } }] },
  };
  mockHome.devices = [device];
  mockHome.commands = { thermostat: { status: 'failed', error: 'Rejected', payload: { state: { target: 21 } } } };
  await render(<DashboardWidget item={{ instanceId: 'device-1', widgetType: 'homenavi.device', settings: { device_id: 'ers-thermostat', controls: ['TARGET'] } }} editing={false} />);
  expect(screen.getByText(/Rejected/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Increase Target'));
  await waitFor(() => expect(mockDeviceCommand).toHaveBeenCalledWith(device, { state: { target: 21 } }));
});

test('single device settings initially select all controls when controls are unspecified', async () => {
  mockHome.devices = [thermostat];
  const save = jest.fn(async (_id: string, _settings: Record<string, unknown>) => ({ ok: true }));
  await render(<WidgetSettingsSheet visible onClose={() => {}} instanceId="device-1" widgetType="homenavi.device" settings={{ device_id: 'ers-thermostat' }} onSaveSettings={save} />);
  const control = screen.getByRole('checkbox', { name: /Control: Target temperature/ });
  expect(control.props.accessibilityState.checked).toBe(true);
  await fireEvent.press(control);
  await fireEvent.press(screen.getByText('Save settings'));
  expect(save).toHaveBeenCalledWith('device-1', { device_id: 'ers-thermostat', controls: [] });
});

test('changing a single widget device clears old selections, while reselecting an alias preserves them', async () => {
  mockHome.devices = [thermostat, { key: 'other', name: 'Other', raw: { state: {}, inputs: [] } }];
  const save = jest.fn(async (_id: string, _settings: Record<string, unknown>) => ({ ok: true }));
  await render(<WidgetSettingsSheet visible onClose={() => {}} instanceId="device-1" widgetType="homenavi.device" settings={{ device_id: 'hdp-thermostat', controls: ['target_temperature'], fields: ['temperature'] }} onSaveSettings={save} />);
  await fireEvent.press(screen.getByText('Thermostat'));
  await fireEvent.press(screen.getByText('Save settings'));
  expect(save).toHaveBeenLastCalledWith('device-1', { device_id: 'ers-thermostat', controls: ['target_temperature'], fields: ['temperature'] });
  await fireEvent.press(screen.getByText('Other'));
  await fireEvent.press(screen.getByText('Save settings'));
  expect(save).toHaveBeenLastCalledWith('device-1', { device_id: 'other', controls: [], fields: [] });
});

test('multi-device settings recognize legacy device identifiers', async () => {
  mockHome.devices = [{ key: 'lamp', ersId: 'ers-1', hdpId: 'hdp-1', name: 'Lamp' }];
  const save = jest.fn(async (_id: string, _settings: Record<string, unknown>) => ({ ok: true }));
  await render(<WidgetSettingsSheet visible onClose={() => {}} instanceId="multi-1" widgetType="homenavi.device.multi" settings={{ device_ids: ['hdp-1', 'missing'] }} onSaveSettings={save} />);
  expect(screen.getByRole('checkbox').props.accessibilityState.checked).toBe(true);
  await fireEvent.press(screen.getByText('Lamp'));
  await fireEvent.press(screen.getByText('Save settings'));
  expect(save).toHaveBeenCalledWith('multi-1', { device_ids: ['missing'] });
});

test('multi-device settings toggle groups without dropping unknown device or group IDs', async () => {
  mockHome.groups = [{ id: 'one', name: 'Lights' }, { id: 'two', name: 'Fans' }];
  const save = jest.fn(async (_id: string, _settings: Record<string, unknown>) => ({ ok: true }));
  await render(<WidgetSettingsSheet visible onClose={() => {}} instanceId="multi-1" widgetType="homenavi.device.multi" settings={{ device_ids: ['missing-device'], group_ids: ['one', 'missing-group'] }} onSaveSettings={save} />);
  await fireEvent.press(screen.getByText('Lights'));
  await fireEvent.press(screen.getByText('Fans'));
  await fireEvent.press(screen.getByText('Save settings'));
  expect(save).toHaveBeenCalledWith('multi-1', { device_ids: ['missing-device'], group_ids: ['missing-group', 'two'] });
});

test('multi-device widget renders mixed groups and sends a group command', async () => {
  const group = { id: 'one', name: 'Lights', aggregatePower: 'mixed', memberCount: 3, powerSummary: { on: 1, off: 1, unavailable: 1, controllable: 2 } };
  mockHome.groups = [group];
  mockHome.devices = [{ key: 'sensor', name: 'Sensor', power: 'not-supported', availability: 'available' }];
  const view = await render(<DashboardWidget item={{ instanceId: 'multi', widgetType: 'homenavi.device.multi', settings: { device_ids: ['sensor'], group_ids: ['one', 'missing', 'one'] } }} editing={false} />);
  expect(screen.getByText('Sensor')).toBeTruthy();
  expect(screen.getByText('2 controls')).toBeTruthy();
  const groupSwitch = screen.getByLabelText('Lights: 1 of 2 on · 1 unavailable');
  expect(groupSwitch.props.accessibilityState.checked).toBe('mixed');
  await fireEvent.press(groupSwitch);
  expect(mockGroupPower).toHaveBeenCalledWith(group, true);
  mockHome.offline = true;
  await view.rerender(<DashboardWidget item={{ instanceId: 'multi', widgetType: 'homenavi.device.multi', settings: { group_ids: ['one'] } }} editing={false} />);
  expect(screen.getByLabelText('Lights: 1 of 2 on · 1 unavailable').props.accessibilityState.disabled).toBe(true);
});

test('multi-device group-only widget disables a group with no available members', async () => {
  mockHome.groups = [{ id: 'one', name: 'Lights', aggregatePower: 'unknown', memberCount: 2, powerSummary: { on: 0, unavailable: 2, controllable: 0 } }];
  await render(<DashboardWidget item={{ instanceId: 'multi', widgetType: 'homenavi.device.multi', settings: { group_ids: ['one'] } }} editing={false} />);
  const groupSwitch = screen.getByLabelText('Lights: 0 of 0 on · 2 unavailable');
  expect(groupSwitch.props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(groupSwitch);
  expect(mockGroupPower).not.toHaveBeenCalled();
});

test('group widget prefers group_id even when group_ids conflicts or is empty', async () => {
  mockHome.groups = [
    { id: 'one', name: 'Preferred', aggregatePower: 'on', memberCount: 1, powerSummary: { on: 1, unavailable: 0, controllable: 1 } },
    { id: 'two', name: 'Other', aggregatePower: 'off', memberCount: 1, powerSummary: { on: 0, unavailable: 0, controllable: 1 } },
  ];
  const item = { instanceId: 'group', widgetType: 'homenavi.group.controls', settings: { group_id: 'one', group_ids: [] as string[] } };
  const view = await render(<DashboardWidget item={item} editing={false} />);
  expect(screen.getByText('Preferred')).toBeTruthy();
  await view.rerender(<DashboardWidget item={{ ...item, settings: { group_id: 'one', group_ids: ['two'] } }} editing={false} />);
  expect(screen.getByText('Preferred')).toBeTruthy();
  expect(screen.queryByText('Other')).toBeNull();
});

test('graph distinguishes empty history from failed and rejected requests', async () => {
  mockHome.devices = [{ key: 'sensor', hdpId: 'sensor', name: 'Sensor', raw: { state: { temperature: 20 }, capabilities: [] } }];
  mockListStatePoints.mockResolvedValueOnce({ success: true, data: { points: [{ payload: { temperature: null } }, { payload: {} }] } });
  const item = { instanceId: 'graph', widgetType: 'homenavi.device.graph', settings: { device_id: 'sensor', metric_key: 'temperature' } };
  const view = await render(<DashboardWidget item={item} editing={false} />);
  await waitFor(() => expect(screen.getByText('No history is available for this metric yet.')).toBeTruthy());
  mockListStatePoints.mockResolvedValueOnce({ success: false, error: 'Server error' });
  mockHome.offline = true;
  await view.rerender(<DashboardWidget item={item} editing={false} />);
  expect(screen.getByText('History is unavailable offline.')).toBeTruthy();
  mockHome.offline = false;
  await view.rerender(<DashboardWidget item={item} editing={false} />);
  await waitFor(() => expect(screen.getByText('History could not be loaded.')).toBeTruthy());
  expect(screen.queryByText('No history is available for this metric yet.')).toBeNull();
  mockListStatePoints.mockRejectedValueOnce(new Error('Network failed'));
  mockHome.offline = true;
  await view.rerender(<DashboardWidget item={item} editing={false} />);
  mockHome.offline = false;
  await view.rerender(<DashboardWidget item={item} editing={false} />);
  await waitFor(() => expect(mockListStatePoints).toHaveBeenCalledTimes(3));
  expect(screen.getByText('History could not be loaded.')).toBeTruthy();
});

test('graph retains successful history after a failed refresh or going offline', async () => {
  mockHome.devices = [{ key: 'sensor', hdpId: 'sensor', name: 'Sensor', raw: { state: { temperature: 20 }, capabilities: [] } }];
  mockListStatePoints.mockResolvedValueOnce({ success: true, data: { points: [{ payload: { temperature: 19 } }, { payload: { temperature: 20 } }] } });
  mockListStatePoints.mockResolvedValueOnce({ success: false });
  const item = { instanceId: 'graph', widgetType: 'homenavi.device.graph', settings: { device_id: 'sensor', metric_key: 'temperature' } };
  const view = await render(<DashboardWidget item={item} editing={false} />);
  await waitFor(() => expect(screen.getByLabelText('temperature history for the last 24 hours')).toBeTruthy());
  mockHome.offline = true;
  await view.rerender(<DashboardWidget item={item} editing={false} />);
  expect(screen.getByText('Offline · showing last known history.')).toBeTruthy();
  mockHome.offline = false;
  await view.rerender(<DashboardWidget item={item} editing={false} />);
  await waitFor(() => expect(screen.getByText('History could not be refreshed. Showing last known history.')).toBeTruthy());
  expect(screen.getByLabelText('temperature history for the last 24 hours')).toBeTruthy();
});

test('map shows real inventory counts and opens the map', async () => {
  mockHome.rooms = [{ id: 'a', name: 'Living room', temperature: { value: 21.2 }, geometry: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] }];
  mockHome.devices = [{ key: 'lamp', mapPosition: { x: 0.5, y: 0.5 } }];
  const view = await render(<MapWidget settings={{}} />);
  expect(screen.getByText('1 room · 1 placed')).toBeTruthy();
  await fireEvent(screen.getByLabelText('Open home map'), 'layout', { nativeEvent: { layout: { width: 300, height: 190 } } });
  expect(screen.getByText('Living room')).toBeTruthy();
  expect(screen.getByText('21.2°')).toBeTruthy();
  const movedTop = StyleSheet.flatten(screen.getByText('Living room').parent?.props.style).top;
  await view.rerender(<MapWidget settings={{ show_devices: false }} />);
  expect(StyleSheet.flatten(screen.getByText('Living room').parent?.props.style).top).not.toBe(movedTop);
  expect(screen.getByText('21.2°')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Open home map'));
  expect(mockNavigate).toHaveBeenCalledWith('/map');
});

test('compact room labels retain temperature when there is no vertical space to stack it', async () => {
  mockHome.rooms = [{ id: 'kitchen', name: 'Kitchen', temperature: { value: 20 }, geometry: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 15 }, { x: 0, y: 15 }] }];
  await render(<MapWidget settings={{}} />);
  await fireEvent(screen.getByLabelText('Open home map'), 'layout', { nativeEvent: { layout: { width: 300, height: 190 } } });
  expect(screen.getByText('Kitchen')).toBeTruthy();
  expect(screen.getByText('20.0°')).toBeTruthy();
});

test('map gives room names enough width when space permits', async () => {
  mockHome.rooms = [{ id: 'bedroom', name: 'Bedroom', temperature: { value: 20 }, geometry: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] }];
  mockHome.devices = [{ key: 'lamp', mapPosition: { x: 50, y: 50 } }];
  await render(<MapWidget settings={{}} />);
  await fireEvent(screen.getByLabelText('Open home map'), 'layout', { nativeEvent: { layout: { width: 300, height: 190 } } });
  const label = StyleSheet.flatten(screen.getByText('Bedroom').parent?.props.style);
  expect(label.width).toBeGreaterThanOrEqual(68);
  expect(screen.getByText('20.0°')).toBeTruthy();
});

test('integration fallback follows catalog source, not the widget ID prefix', async () => {
  mockHome.widgetCatalog = [
    { id: 'custom.weather', source: 'integration', display_name: 'Custom weather' },
    { id: 'integration.local', source: 'first_party' },
  ];
  const view = await render(<DashboardWidget item={{ instanceId: 'one', widgetType: 'custom.weather', settings: {} }} editing={false} />);
  expect(screen.getByText('Custom weather')).toBeTruthy();
  expect(screen.getByText(/sign in separately/)).toBeTruthy();
  await view.rerender(<DashboardWidget item={{ instanceId: 'two', widgetType: 'integration.local', settings: {} }} editing={false} />);
  expect(screen.queryByText(/sign in separately/)).toBeNull();
  expect(screen.getByText('This widget is available in the HomeNavi web app.')).toBeTruthy();
});

test('integration fallback preserves the configured base path without query or fragment', async () => {
  mockSession.profile.baseUrl = 'https://home.example/homenavi/?query=ignored#fragment';
  await render(<IntegrationWidget name="Custom widget" />);
  expect(screen.getByText(/sign in separately/)).toBeTruthy();
  await fireEvent.press(screen.getByText('Open web dashboard'));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://home.example/homenavi');
});

test('integration fallback disables browser access in demo and offline', async () => {
  mockSession.profile.demo = true;
  const view = await render(<IntegrationWidget name="Custom widget" />);
  expect(screen.getByText(/not available in demo mode/)).toBeTruthy();
  expect(screen.getByText('Open web dashboard').parent?.props.accessibilityState.disabled).toBe(true);
  mockSession.profile.demo = false;
  mockHome.offline = true;
  await view.rerender(<IntegrationWidget name="Custom widget" />);
  expect(screen.getByText(/Connect to the server/)).toBeTruthy();
});

test('integration fallback rejects unsafe server URLs', async () => {
  mockSession.profile.baseUrl = 'javascript:alert(1)';
  await render(<IntegrationWidget name="Custom widget" />);
  await fireEvent.press(screen.getByText('Open web dashboard'));
  expect(screen.getByRole('alert')).toHaveTextContent('Could not open the web dashboard.');
  expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
});

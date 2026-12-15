import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Platform, StyleSheet } from 'react-native';

import { createDemoClient } from '@/demo/demoClient';
import { MapEditor, pointInRoom, validRoomShape } from './MapEditor';

const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const renderEditor = async (client: ReturnType<typeof createDemoClient>, rooms: any[], devices: any[] = []) => {
  const onClose = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><MapEditor visible rooms={rooms} devices={devices} client={client} offline={false} onClose={onClose} onSaved={async () => {}} /></SafeAreaProvider>);
  await fireEvent(screen.getByTestId('map-editor-canvas'), 'layout', { nativeEvent: { layout: { width: 400, height: 336 } } });
  return onClose;
};
const tap = async (x: number, y: number) => fireEvent.press(screen.getByTestId('map-editor-canvas'), { nativeEvent: { pageX: NaN, pageY: NaN, locationX: x, locationY: y } });

test('rejects degenerate and crossing outlines and finds a room for placement', () => {
  const square = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  expect(validRoomShape(square)).toBe(true);
  expect(validRoomShape([square[0], square[2], square[1], square[3]])).toBe(false);
  expect(validRoomShape([square[0], square[1], square[1]])).toBe(false);
  expect(pointInRoom({ x: 50, y: 50 }, square)).toBe(true);
  expect(pointInRoom({ x: 150, y: 50 }, square)).toBe(false);
});

test('draws and persists a new room through the server client', async () => {
  const client = createDemoClient();
  const onClose = await renderEditor(client, []);
  await fireEvent.press(screen.getByText('Draw'));
  await fireEvent.changeText(screen.getByLabelText('Room name'), 'Office');
  await tap(80, 80);
  await tap(280, 80);
  await tap(280, 240);
  await fireEvent.press(screen.getByLabelText('Save map changes'));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  const result = await client.listErsRooms();
  expect(result.data.find((room: any) => room.name === 'Office').meta.map.points).toHaveLength(3);
});

test('drawing uses web snapping to align new corners with existing rooms', async () => {
  const client = createDemoClient();
  const raw = (await client.listErsRooms()).data[0];
  const room = { id: raw.id, name: raw.name, geometry: raw.meta.map.points, raw };
  await renderEditor(client, [room]);
  await fireEvent.press(screen.getByText('Draw'));
  await fireEvent.press(screen.getByText('+ New room'));
  await fireEvent.changeText(screen.getByLabelText('Room name'), 'Snapped');
  const height = StyleSheet.flatten(screen.getByTestId('map-editor-canvas').props.style).height;
  const scale = Math.max(580 / 400, 500 / height, 1);
  const originX = 210 - 400 * scale / 2, originY = 170 - height * scale / 2;
  const tapWorld = async (x: number, y: number) => tap((x - originX) / scale, (y - originY) / scale);
  await tapWorld(2, 2);
  await tapWorld(418, 3);
  await tapWorld(419, 338);
  await fireEvent.press(screen.getByLabelText('Save map changes'));
  await waitFor(async () => expect((await client.listErsRooms()).data.some((item: any) => item.name === 'Snapped')).toBe(true));
  const saved = (await client.listErsRooms()).data.find((item: any) => item.name === 'Snapped');
  expect(saved.meta.map.points).toEqual([{ x: 2, y: 0 }, { x: 420, y: 0 }, { x: 420, y: 338 }]);
});

test('refuses to overwrite a room changed by another editor', async () => {
  const client = createDemoClient();
  const raw = (await client.listErsRooms()).data[0];
  const room = { id: raw.id, name: raw.name, geometry: raw.meta.map.points, raw };
  await renderEditor(client, [room]);
  await fireEvent.press(screen.getByLabelText('Corner 1'), { stopPropagation: () => {} });
  await fireEvent.press(screen.getByLabelText('Move corner right'));
  await client.patchErsRoom(raw.id, { name: 'Changed elsewhere' });
  await fireEvent.press(screen.getByLabelText('Save map changes'));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/changed elsewhere/));
  expect((await client.listErsRooms()).data[0].meta.map.points).toEqual(raw.meta.map.points);
});

test('moving a corner does not rewrite a room name or slug', async () => {
  const client = createDemoClient();
  const patch = jest.spyOn(client, 'patchErsRoom');
  const raw = (await client.listErsRooms()).data[0];
  await renderEditor(client, [{ id: raw.id, name: raw.name, geometry: raw.meta.map.points, raw }]);
  await fireEvent.press(screen.getByLabelText('Corner 1'), { stopPropagation: () => {} });
  await fireEvent.press(screen.getByLabelText('Move corner right'));
  await fireEvent.press(screen.getByLabelText('Save map changes'));
  await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
  expect(patch.mock.calls[0][1]).not.toHaveProperty('name');
});

test('selects web map corners by click and keyboard', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  try {
    const client = createDemoClient();
    const raw = (await client.listErsRooms()).data[0];
    await renderEditor(client, [{ id: raw.id, name: raw.name, geometry: raw.meta.map.points, raw }]);
    await fireEvent(screen.getByLabelText('Corner 1'), 'click', { stopPropagation: jest.fn() });
    expect(screen.getByLabelText('Move corner right')).toBeTruthy();
    const preventDefault = jest.fn();
    await fireEvent(screen.getByLabelText('Corner 2'), 'keyDown', { key: 'Enter', preventDefault, stopPropagation: jest.fn() });
    expect(preventDefault).toHaveBeenCalled();
    expect(screen.getByLabelText('Move corner right')).toBeTruthy();
  } finally {
    jest.restoreAllMocks();
  }
});

test('places a device without discarding favorite fields', async () => {
  const client = createDemoClient();
  const rawRooms = (await client.listErsRooms()).data;
  const rawDevice = (await client.listErsDevices()).data[0];
  const rooms = rawRooms.map((raw: any) => ({ id: raw.id, name: raw.name, geometry: raw.meta.map.points, raw }));
  const device = { key: rawDevice.id, ersId: rawDevice.id, name: rawDevice.name, roomId: rawDevice.room_id, mapPosition: rawDevice.meta.map, raw: rawDevice };
  const onClose = await renderEditor(client, rooms, [device]);
  await fireEvent.press(screen.getByLabelText('Add device to map'));
  await fireEvent.press(screen.getByText(rawDevice.name));
  await tap(100, 140);
  await fireEvent.press(screen.getByLabelText('Save map changes'));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  const saved = (await client.listErsDevices()).data[0];
  expect(saved.meta.map.favorite_fields).toEqual(rawDevice.meta.map.favorite_fields);
  expect(saved.meta.map.x).not.toBe(rawDevice.meta.map.x);
});

import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable as MockPressable, StyleSheet, Text as MockText, Vibration, View as MockView } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { createGestureController, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import HomeScreen from '@/app/(tabs)/index';

const mockSave = jest.fn<(doc: any) => Promise<{ ok: boolean; conflict?: boolean; error?: string }>>();
let mockResult: { ok: boolean; conflict?: boolean; error?: string } | undefined;
const mockDoc = {
  custom: { keep: true },
  items: [
    { instance_id: 'a', widget_type: 'first', settings: { old: 1 }, extra: 'keep' },
    { instance_id: 'b', widget_type: 'second', settings: { untouched: true } },
    { instance_id: 'hidden', widget_type: 'first', enabled: false, settings: { hidden: true } },
  ],
  layouts_by_cols: { 1: [{ i: 'a', x: 0, y: 0, w: 1, h: 4 }, { i: 'b', x: 0, y: 4, w: 1, h: 4 }], 2: [{ i: 'a', x: 0, y: 0, w: 1, h: 4 }, { i: 'b', x: 1, y: 0, w: 1, h: 4 }], 4: [{ i: 'a', x: 2, y: 0, w: 2, h: 5 }] },
};

jest.mock('@/state/SessionProvider', () => ({ useSession: () => ({ user: null }) }));
jest.mock('@/lib/pkce', () => ({ createIdempotencyKey: () => 'test-key' }));
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => ({
  loading: false, devices: [], dashboard: { doc: JSON.stringify(mockDoc), layout_version: 1 },
  widgetCatalog: [{ id: 'first', display_name: 'First' }, { id: 'second', display_name: 'Second' }, { id: 'vendor.widget', source: 'integration', display_name: 'Integration' }, { id: 'integration.native', source: 'homenavi', display_name: 'Native' }],
  saveDashboardDoc: mockSave, offline: false, error: null, refresh: jest.fn(),
}) }));
jest.mock('@/components/ui/Toast', () => ({ useToast: () => mockToast }));
const mockToast = jest.fn();
jest.mock('@/components/ui/Screen', () => ({ Screen: ({ children, headerAccessory }: any) => <MockView>{headerAccessory}{children}</MockView> }));
jest.mock('@/components/ui/Sheet', () => ({ Sheet: ({ visible, children }: any) => visible ? <MockView>{children}</MockView> : null }));
jest.mock('@/components/dashboard/DashboardWidgets', () => {
  return {
    WidgetFrame: ({ children }: any) => <MockView>{children}</MockView>,
    DashboardWidget: ({ item, onSaveSettings }: any) => <MockPressable accessibilityLabel={`Settings ${item.instanceId}`} onPress={async () => { mockResult = await onSaveSettings?.(item.instanceId, { updated: true }); }}><MockText>{item.instanceId}</MockText></MockPressable>,
  };
});

beforeEach(() => {
  mockSave.mockReset();
  mockSave.mockResolvedValue({ ok: true });
  mockResult = undefined;
});

test('expands a measured widget without internal scrolling or saving the layout', async () => {
  await render(<GestureHandlerRootView><HomeScreen /></GestureHandlerRootView>);
  await fireEvent(screen.getByTestId('widget-content-a'), 'layout', { nativeEvent: { layout: { width: 300, height: 300 } } });
  let items = screen.getAllByTestId('dashboard-grid-item');
  expect(StyleSheet.flatten(items[0].props.style).height).toBe(350);
  expect(StyleSheet.flatten(items[1].props.style).top).toBe(7 * 53);
  await fireEvent.press(screen.getByLabelText('Edit dashboard'));
  items = screen.getAllByTestId('dashboard-grid-item');
  expect(StyleSheet.flatten(items[0].props.style).height).toBe(350);
  expect(mockSave).not.toHaveBeenCalled();
});

test('settings preserve the whole document and propagate version conflicts', async () => {
  mockSave.mockResolvedValueOnce({ ok: false, conflict: true, error: 'Conflict' });
  await render(<GestureHandlerRootView><HomeScreen /></GestureHandlerRootView>);
  await fireEvent.press(screen.getByLabelText('Settings a'));
  expect(mockResult).toEqual({ ok: false, conflict: true, error: 'Conflict' });
  expect(mockSave).toHaveBeenCalledWith({ ...mockDoc, items: [{ ...mockDoc.items[0], settings: { updated: true } }, ...mockDoc.items.slice(1)] });
});

test('pending layout changes block settings, and integration entries are explicitly web-only', async () => {
  await render(<GestureHandlerRootView><HomeScreen /></GestureHandlerRootView>);
  await fireEvent.press(screen.getByLabelText('Edit dashboard'));
  await fireEvent.press(screen.getByLabelText('Add widget'));
  expect(screen.getByLabelText('Add Integration, opens in web app')).toBeTruthy();
  expect(screen.getByLabelText('Add Native')).toBeTruthy();
  expect(screen.getAllByText(/Separate sign-in may be required/)).toHaveLength(1);
  await fireEvent(screen.getByLabelText('Drag First'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  await fireEvent.press(screen.getByLabelText('Done editing dashboard'));
  await fireEvent.press(screen.getByLabelText('Settings a'));
  expect(mockResult).toMatchObject({ ok: false });
  expect(mockSave).not.toHaveBeenCalled();
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 900)); });
  expect(mockSave).toHaveBeenCalledTimes(1);
  const saved = mockSave.mock.calls[0][0];
  expect(saved.layouts_by_cols['1'].map((entry: any) => entry.i)).toEqual(['b', 'a']);
  expect(saved.layouts_by_cols['4']).toEqual([expect.objectContaining(mockDoc.layouts_by_cols[4][0])]);
  expect(saved.items).toEqual(mockDoc.items);
});

test('dragging a widget on a wide dashboard persists that column layout', async () => {
  const vibration = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => {});
  await render(<GestureHandlerRootView><HomeScreen /></GestureHandlerRootView>);
  await fireEvent(screen.getByTestId('dashboard-grid'), 'layout', { nativeEvent: { layout: { width: 812, height: 600, x: 0, y: 0 } } });
  await fireEvent.press(screen.getByLabelText('Edit dashboard'));
  const direct = getByGestureTestId('dashboard-drag-direct-a');
  const held = getByGestureTestId('dashboard-drag-hold-a');
  expect(direct.config.minDist).toBe(6);
  expect(held.config.activateAfterLongPress).toBe(350);
  const heldController = createGestureController(held);
  await act(async () => { heldController.begin(); heldController.fail({ translationX: 412 }); });
  expect(vibration).not.toHaveBeenCalled();
  expect(screen.getAllByLabelText(/^Drag /).map((handle) => handle.props.accessibilityLabel)).toEqual(['Drag First', 'Drag Second']);
  await act(async () => { heldController.begin(); heldController.activate({ translationX: 0, translationY: 0 }); heldController.cancel({ translationX: 412, translationY: 0 }); });
  expect(screen.getAllByLabelText(/^Drag /).map((handle) => handle.props.accessibilityLabel)).toEqual(['Drag First', 'Drag Second']);
  expect(screen.queryByTestId('dashboard-drop-preview')).toBeNull();
  const controller = createGestureController(direct);
  await act(async () => { controller.begin(); controller.activate({ translationX: 0, translationY: 0 }); controller.update({ translationX: 412, translationY: 0 }); });
  const placeholder = StyleSheet.flatten(screen.getByTestId('dashboard-drop-preview').props.style);
  expect(placeholder).toMatchObject({ left: 412, top: 0, width: 400, height: 200 });
  expect(mockSave).not.toHaveBeenCalled();
  await act(async () => controller.end({ translationX: 412, translationY: 0 }));
  expect(vibration).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId('dashboard-drop-preview')).toBeNull();
  expect(screen.getAllByLabelText(/^Drag /).map((handle) => handle.props.accessibilityLabel)).toEqual(['Drag Second', 'Drag First']);
  const secondMove = createGestureController(getByGestureTestId('dashboard-drag-hold-a'));
  await act(async () => { secondMove.begin(); secondMove.activate(); secondMove.update({ translationX: -412, translationY: 0 }); });
  expect(StyleSheet.flatten(screen.getByTestId('dashboard-drop-preview').props.style)).toMatchObject({ left: 0, top: 0 });
  await act(async () => secondMove.cancel({ translationX: -412, translationY: 0 }));
  expect(screen.getAllByLabelText(/^Drag /).map((handle) => handle.props.accessibilityLabel)).toEqual(['Drag Second', 'Drag First']);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 900)); });
  expect(mockSave.mock.calls[0][0].layouts_by_cols['2'].map((entry: any) => entry.i)).toEqual(['b', 'a']);
  vibration.mockRestore();
});

test('a later reorder waits for the in-flight save and is saved afterwards', async () => {
  let finish!: (result: { ok: boolean }) => void;
  mockSave.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await render(<GestureHandlerRootView><HomeScreen /></GestureHandlerRootView>);
  await fireEvent.press(screen.getByLabelText('Edit dashboard'));
  await fireEvent(screen.getByLabelText('Drag First'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 900)); });
  expect(mockSave).toHaveBeenCalledTimes(1);
  await fireEvent(screen.getByLabelText('Drag First'), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 900)); });
  expect(mockSave).toHaveBeenCalledTimes(1);
  await act(async () => { finish({ ok: true }); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 900)); });
  expect(mockSave).toHaveBeenCalledTimes(2);
  expect(mockSave.mock.calls[1][0].layouts_by_cols['1'].map((entry: any) => entry.i)).toEqual(['a', 'b']);
});

test('cancels a drop if the layout changed during the gesture', async () => {
  await render(<GestureHandlerRootView><HomeScreen /></GestureHandlerRootView>);
  await fireEvent(screen.getByTestId('dashboard-grid'), 'layout', { nativeEvent: { layout: { width: 812, height: 600, x: 0, y: 0 } } });
  await fireEvent.press(screen.getByLabelText('Edit dashboard'));
  const controller = createGestureController(getByGestureTestId('dashboard-drag-direct-a'));
  await act(async () => { controller.begin(); controller.activate(); controller.update({ translationX: 412, translationY: 0 }); });
  await fireEvent.press(screen.getByLabelText('Make First taller'));
  await act(async () => controller.end({ translationX: 412, translationY: 0 }));
  expect(screen.queryByTestId('dashboard-drop-preview')).toBeNull();
  expect(mockToast).toHaveBeenCalledWith('Dashboard changed during the drag. Please try again.', 'error');
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 900)); });
  const layout = mockSave.mock.calls[0][0].layouts_by_cols['2'];
  expect(layout.map((item: any) => item.i)).toEqual(['a', 'b']);
  expect(layout[0].h).toBe(5);
});

test('adding a listed integration widget retains existing widgets and layouts', async () => {
  await render(<GestureHandlerRootView><HomeScreen /></GestureHandlerRootView>);
  await fireEvent.press(screen.getByLabelText('Edit dashboard'));
  await fireEvent.press(screen.getByLabelText('Add widget'));
  await fireEvent.press(screen.getByLabelText('Add Integration, opens in web app'));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 900)); });
  const saved = mockSave.mock.calls[0][0];
  expect(saved.items.slice(0, 3)).toEqual(mockDoc.items);
  expect(saved.items[3]).toMatchObject({ widget_type: 'vendor.widget', enabled: true });
  expect(saved.layouts_by_cols['4'][0]).toEqual(expect.objectContaining(mockDoc.layouts_by_cols[4][0]));
});

test('smart layout offers sizing options and saves only the current mode', async () => {
  await render(<GestureHandlerRootView><HomeScreen /></GestureHandlerRootView>);
  await fireEvent.press(screen.getByLabelText('Edit dashboard'));
  await fireEvent.press(screen.getByLabelText('Smart layout'));
  await fireEvent.press(screen.getByLabelText('Reduce heights to preferred size'));
  await fireEvent.press(screen.getByText('Apply smart layout'));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 900)); });
  const saved = mockSave.mock.calls[0][0];
  expect(saved.layouts_by_cols['1'].map((entry: any) => entry.i)).toEqual(['a', 'b']);
  expect(saved.layouts_by_cols['4']).toEqual([expect.objectContaining(mockDoc.layouts_by_cols[4][0])]);
  expect(saved.items).toEqual(mockDoc.items);
});

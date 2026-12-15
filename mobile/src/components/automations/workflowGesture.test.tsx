import { afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';
import { GestureHandlerRootView, State, useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConnectionOutput, connectionPreviewPath, connectionTargetAt, useConnectionPreview } from './WorkflowConnectionGesture';
import { WorkflowView } from './WorkflowView';
import { WorkflowClient } from './workflowEdit';

const metrics = { frame: { x: 0, y: 0, width: 844, height: 390 }, insets: { top: 0, left: 59, right: 0, bottom: 21 } };
const definition = {
  version: 'automation',
  nodes: [
    { id: 'start', kind: 'trigger.manual', x: -40.5, y: 9 },
    { id: 'if', kind: 'logic.if', x: 200, y: 80, data: { path: 'state.on', op: 'eq', value: true } },
    { id: 'wait', kind: 'logic.sleep', x: 400, y: -7, data: { duration_sec: 5 } },
  ],
  edges: [{ from: 'start', to: 'if' }],
};
const makeClient = () => ({
  getWorkflow: jest.fn<WorkflowClient['getWorkflow']>().mockResolvedValue({ success: true, status: 200, data: { definition } }),
  updateWorkflow: jest.fn<WorkflowClient['updateWorkflow']>().mockImplementation(async (_id, value) => ({ success: true, status: 200, data: { definition: value } })),
});

afterEach(() => { jest.restoreAllMocks(); });

test('drag preview tracks the touch and a cancelled gesture clears it', async () => {
  let state: ReturnType<typeof useConnectionPreview> | undefined;
  const onDrop = jest.fn();
  function Harness() {
    const preview = useConnectionPreview();
    const horizontal = useNativeGesture({});
    const vertical = useNativeGesture({});
    state = preview;
    return <GestureHandlerRootView><ConnectionOutput anchor={{ id: 'a', x: 100, y: 120 }} preview={preview} horizontal={horizontal} vertical={vertical} onDrop={onDrop} /></GestureHandlerRootView>;
  }
  await render(<Harness />);
  const gesture = getByGestureTestId('workflow-connect-a') as ReturnType<typeof usePanGesture>;
  expect(gesture.gestureRelations.blocksHandlers).toHaveLength(2);
  await act(async () => {
    gesture.config.onBegin?.({ x: 26, y: 18 } as any);
    gesture.config.onActivate?.({ translationX: 10, translationY: 4 } as any);
    if (typeof gesture.config.onUpdate === 'function') gesture.config.onUpdate({ translationX: 30, translationY: 12 } as any);
  });
  expect(state?.active.get()).toBe(true);
  expect(connectionPreviewPath(state!.x1.get(), state!.y1.get(), state!.x2.get(), state!.y2.get())).toBe('M 100 120 C 135 120, 99 128, 134 128');
  await act(async () => { gesture.config.onDeactivate?.({ canceled: true, translationX: 30, translationY: 12 } as any); });
  expect(state?.active.get()).toBe(false);
  expect(onDrop).not.toHaveBeenCalled();
  expect(connectionTargetAt([{ id: 'a', x: 10, y: 10 }], 100, 100)).toBeNull();
});

test('dragging an output to an input creates and saves an edge without changing positions', async () => {
  const client = makeClient();
  await render(<SafeAreaProvider initialMetrics={metrics}><WorkflowView visible name="Test" workflowId="id" definition={definition} onClose={() => {}} client={client} /></SafeAreaProvider>);
  expect(screen.getByTestId('workflow-viewport').props.horizontal).toBe(true);
  await act(async () => {
    fireGestureHandler(getByGestureTestId('workflow-connect-if'), [
      { state: State.BEGAN, x: 22, y: 22, translationX: 0, translationY: 0 },
      { state: State.ACTIVE, x: 26, y: 14, translationX: 4, translationY: -8 },
      { state: State.ACTIVE, x: 32, y: -65, translationX: 10, translationY: -87 },
      { state: State.END, x: 32, y: -65, translationX: 10, translationY: -87 },
    ]);
  });
  await waitFor(() => expect(screen.getByTestId('workflow-edge-if->wait#1')).toBeTruthy());
  await fireEvent.press(screen.getByLabelText('Save workflow'));
  await waitFor(() => expect(client.updateWorkflow).toHaveBeenCalledTimes(1));
  const saved = client.updateWorkflow.mock.calls[0][1] as typeof definition;
  expect(saved.nodes.map(({ x, y }) => ({ x, y }))).toEqual(definition.nodes.map(({ x, y }) => ({ x, y })));
});

test('cancelled, empty and invalid drops never create connections', async () => {
  const client = makeClient();
  await render(<SafeAreaProvider initialMetrics={metrics}><WorkflowView visible name="Test" workflowId="id" definition={definition} onClose={() => {}} client={client} /></SafeAreaProvider>);
  const gesture = getByGestureTestId('workflow-connect-if');
  const drag = async (x: number, y: number, state: typeof State.END | typeof State.CANCELLED) => act(async () => {
    fireGestureHandler(gesture, [
      { state: State.BEGAN, x: 22, y: 22 },
      { state: State.ACTIVE, x: 22 + x, y: 22 + y, translationX: x, translationY: y },
      { state, x: 22 + x, y: 22 + y, translationX: x, translationY: y },
    ]);
  });
  await drag(10, -87, State.CANCELLED);
  expect(screen.queryByTestId('workflow-edge-if->wait#1')).toBeNull();
  await drag(40, 100, State.END);
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/cancelled/));
  // The source's own input is 190 points to the left.
  await drag(-190, 0, State.END);
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/itself/));
  expect(client.updateWorkflow).not.toHaveBeenCalled();
});

test('dragging uses scaled canvas coordinates and rejects cycles', async () => {
  const client = makeClient();
  await render(<SafeAreaProvider initialMetrics={metrics}><WorkflowView visible name="Test" workflowId="id" definition={definition} onClose={() => {}} client={client} /></SafeAreaProvider>);
  await fireEvent.press(screen.getByLabelText('Zoom out'));
  await fireEvent.scroll(screen.getByTestId('workflow-viewport'), { nativeEvent: { contentOffset: { x: 90, y: 0 } } });
  const drag = async (id: string, x: number, y: number) => act(async () => {
    fireGestureHandler(getByGestureTestId(`workflow-connect-${id}`), [
      { state: State.BEGAN, x: 22, y: 22 },
      { state: State.ACTIVE, x: 22 + x, y: 22 + y, translationX: x, translationY: y },
      { state: State.END, x: 22 + x, y: 22 + y, translationX: x, translationY: y },
    ]);
  });
  await drag('if', 7.5, -65.25);
  await waitFor(() => expect(screen.getByTestId('workflow-edge-if->wait#1')).toBeTruthy());
  await drag('wait', -292.5, 65.25);
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/cycle/));
  expect(screen.queryByTestId('workflow-edge-wait->if#2')).toBeNull();
});

test.each([{ left: 59, right: 0 }, { left: 0, right: 59 }])('nested workflow and sheet modals retain landscape orientations and cutout insets: %o', async ({ left, right }) => {
  const landscape = { ...metrics, insets: { ...metrics.insets, left, right } };
  const view = await render(<SafeAreaProvider initialMetrics={landscape}><WorkflowView visible name="Test" workflowId="id" definition={definition} onClose={() => {}} client={makeClient()} /></SafeAreaProvider>);
  await fireEvent.press(screen.getByLabelText('If, node if'));
  const modals = view.container.queryAll((instance) => instance.type === 'Modal');
  expect(modals).toHaveLength(2);
  modals.forEach((modal) => expect(modal.props.supportedOrientations).toEqual(expect.arrayContaining(['portrait', 'landscape-left', 'landscape-right'])));
  const panel = StyleSheet.flatten(screen.getByTestId('sheet-panel').props.style);
  expect(panel.paddingLeft).toBe(left + 20);
  expect(panel.paddingRight).toBe(right + 20);
});

test('web confirmations require approval before removing or discarding', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  const oldConfirm = Object.getOwnPropertyDescriptor(window, 'confirm');
  const confirm = jest.fn<() => boolean>().mockReturnValue(false);
  Object.defineProperty(window, 'confirm', { configurable: true, value: confirm });
  try {
    const onClose = jest.fn();
    await render(<SafeAreaProvider initialMetrics={metrics}><WorkflowView visible name="Test" workflowId="id" definition={definition} onClose={onClose} client={makeClient()} /></SafeAreaProvider>);
    await fireEvent.press(screen.getByLabelText('If, node if'));
    await fireEvent.press(screen.getByText('Remove connection 1'));
    expect(screen.getByTestId('workflow-edge-start->if#0')).toBeTruthy();
    confirm.mockReturnValueOnce(true);
    await fireEvent.press(screen.getByText('Remove connection 1'));
    expect(screen.queryByTestId('workflow-edge-start->if#0')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Path'), 'changed');
    await fireEvent.press(screen.getByText('Connect to another step'));
    expect(screen.getByLabelText('Path').props.value).toBe('changed');
    confirm.mockReturnValueOnce(true);
    await fireEvent.press(screen.getByText('Connect to another step'));
    await fireEvent.press(screen.getByLabelText('Back to automation'));
    expect(onClose).not.toHaveBeenCalled();
    confirm.mockReturnValueOnce(true);
    await fireEvent.press(screen.getByLabelText('Back to automation'));
    expect(onClose).toHaveBeenCalledTimes(1);
  } finally {
    if (oldConfirm) Object.defineProperty(window, 'confirm', oldConfirm);
    else Reflect.deleteProperty(window, 'confirm');
  }
});

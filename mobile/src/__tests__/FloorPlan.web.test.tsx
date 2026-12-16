import { afterEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { FloorPlan } from '@/components/map/FloorPlan';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

afterEach(() => { jest.restoreAllMocks(); });

test('selects a room from its web map shape without native responder props', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  const onSelect = jest.fn();
  const room = { id: 'kitchen', name: 'Kitchen', geometry: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], devices: [], lightsOn: null, temperature: null };
  const { root, getByTestId } = await render(<GestureHandlerRootView><FloorPlan rooms={[room]} onSelect={onSelect} /></GestureHandlerRootView>);
  await fireEvent(getByTestId('map-viewport'), 'layout', { nativeEvent: { layout: { width: 350, height: 300 } } });
  if (!root) throw new Error('Floor plan did not render.');
  const [shape] = root.queryAll((node) => node.type === 'polygon');
  expect(shape).toBeDefined();
  expect(shape.props.onStartShouldSetResponder).toBeUndefined();
  await fireEvent(shape, 'click');
  expect(onSelect).toHaveBeenCalledWith('kitchen');
});

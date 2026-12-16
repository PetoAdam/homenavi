import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, render, waitFor } from '@testing-library/react-native';
import { Platform, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { backToDevices, backToMore, useAccountSwipeBack } from './useAccountSwipeBack';

const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockCanGoBack = jest.fn<() => boolean>();
jest.mock('expo-router', () => ({ router: { back: () => mockBack(), canGoBack: () => mockCanGoBack(), replace: (path: string) => mockReplace(path) } }));

function Harness() {
  const { swipe } = useAccountSwipeBack();
  return <GestureHandlerRootView><GestureDetector gesture={swipe}><View /></GestureDetector></GestureHandlerRootView>;
}

beforeEach(() => {
  mockBack.mockClear();
  mockReplace.mockClear();
  mockCanGoBack.mockReset().mockReturnValue(true);
});
afterEach(() => { jest.restoreAllMocks(); });

test('Android edge swipe navigates back, while a vertical drag does not', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  await render(<Harness />);
  const gesture = getByGestureTestId('account-swipe-back');
  await act(async () => {
    fireGestureHandler(gesture, [
      { state: State.BEGAN, translationX: 0, translationY: 0 },
      { state: State.ACTIVE, translationX: 90, translationY: 4 },
      { state: State.END, translationX: 90, translationY: 4, velocityX: 0 },
    ]);
  });
  await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
  await act(async () => {
    fireGestureHandler(gesture, [
      { state: State.BEGAN, translationX: 0, translationY: 0 },
      { state: State.ACTIVE, translationX: 25, translationY: 70 },
      { state: State.END, translationX: 25, translationY: 70, velocityX: 0 },
    ]);
  });
  expect(mockBack).toHaveBeenCalledTimes(1);
});

test('uses More as a fallback when no previous route exists', () => {
  mockCanGoBack.mockReturnValue(false);
  backToMore();
  expect(mockReplace).toHaveBeenCalledWith('/(tabs)/more');
  expect(mockBack).not.toHaveBeenCalled();
});

test('device details fall back to Devices when no previous route exists', () => {
  mockCanGoBack.mockReturnValue(false);
  backToDevices();
  expect(mockReplace).toHaveBeenCalledWith('/(tabs)/devices');
});

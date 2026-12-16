import { afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Animated, Text } from 'react-native';
import { ProfileDisclosure } from './ProfileDisclosure';

afterEach(() => { jest.restoreAllMocks(); });

test('opens and closes immediately when reduced motion is enabled', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const timing = jest.spyOn(Animated, 'timing');
  await render(<ProfileDisclosure title="Security" detail="Manage security" icon="shield-outline"><Text>Details</Text></ProfileDisclosure>);
  await act(async () => { await Promise.resolve(); });
  const button = screen.getByRole('button', { name: 'Security' });
  await fireEvent.press(button);
  await fireEvent(screen.getByTestId('profile-disclosure-content'), 'layout', { nativeEvent: { layout: { height: 120 } } });
  expect(screen.getByText('Details')).toBeTruthy();
  expect(button.props.accessibilityState.expanded).toBe(true);
  expect(timing).not.toHaveBeenCalled();
  await fireEvent.press(button);
  expect(screen.queryByText('Details')).toBeNull();
});

test('keeps content open after rapidly reversing a close animation', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  await render(<ProfileDisclosure title="Security" detail="Manage security" icon="shield-outline"><Text>Details</Text></ProfileDisclosure>);
  const button = screen.getByRole('button', { name: 'Security' });
  await fireEvent.press(button);
  await fireEvent(screen.getByTestId('profile-disclosure-content'), 'layout', { nativeEvent: { layout: { height: 120 } } });
  await fireEvent.press(button);
  await fireEvent.press(button);
  await waitFor(() => expect(button.props.accessibilityState.expanded).toBe(true));
  expect(screen.getByText('Details')).toBeTruthy();
});

import { beforeEach, expect, jest, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { View as MockView } from 'react-native';
import RootLayout from '@/app/_layout';

let mockReducedMotion = false;
let mockStatus = 'ready';
jest.mock('expo-router', () => {
  const Stack = ({ children, screenOptions }: { children: ReactNode; screenOptions: object }) => <MockView testID="stack" accessibilityHint={JSON.stringify(screenOptions)}>{children}</MockView>;
  Stack.Screen = function MockScreen({ name, options }: { name: string; options?: object }) { return <MockView testID={`stack-${name}`} accessibilityHint={JSON.stringify(options)} />; };
  Stack.Protected = function MockProtected({ guard, children }: { guard: boolean; children: ReactNode }) { return guard ? <MockView>{children}</MockView> : null; };
  return { Stack };
});
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(async () => {}), hideAsync: jest.fn(async () => {}) }));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: jest.fn(async () => {}) }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: ({ children }: { children: ReactNode }) => <MockView>{children}</MockView> }));
jest.mock('@/components/ui/primitives', () => ({ useReducedMotion: () => mockReducedMotion }));
jest.mock('@/components/ui/Toast', () => ({ ToastProvider: ({ children }: { children: ReactNode }) => <MockView>{children}</MockView> }));
jest.mock('@/state/HomeDataProvider', () => ({ HomeDataProvider: ({ children }: { children: ReactNode }) => <MockView>{children}</MockView> }));
jest.mock('@/state/SessionProvider', () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => <MockView>{children}</MockView>,
  useSession: () => ({ status: mockStatus, profile: { id: 'home' }, user: { id: 'user' } }),
}));

beforeEach(() => { mockReducedMotion = false; mockStatus = 'ready'; });

test('native detail screens default to horizontal transitions while tabs keep their own animation', async () => {
  const view = await render(<RootLayout />);
  const options = (name: string) => JSON.parse(screen.getByTestId(`stack-${name}`).props.accessibilityHint);
  const defaults = () => JSON.parse(screen.getByTestId('stack').props.accessibilityHint);
  expect(defaults()).toMatchObject({ animation: 'ios_from_right', gestureEnabled: true, fullScreenGestureEnabled: true, gestureDirection: 'horizontal' });
  for (const name of ['profile', 'people', 'settings']) expect(screen.getByTestId(`stack-${name}`).props.accessibilityHint).toBeUndefined();
  expect(options('device/[id]')).toMatchObject({ fullScreenGestureEnabled: false });
  expect(options('(tabs)')).toMatchObject({ animation: 'fade', gestureEnabled: false });
  mockReducedMotion = true;
  await view.rerender(<RootLayout />);
  expect(defaults()).toMatchObject({ animation: 'none', gestureEnabled: true, fullScreenGestureEnabled: false });
  expect(options('(tabs)')).toMatchObject({ animation: 'none', gestureEnabled: false });
  mockStatus = 'needs-login';
  mockReducedMotion = false;
  await view.rerender(<RootLayout />);
  expect(options('(auth)')).toMatchObject({ animation: 'fade', gestureEnabled: false });
});

import { afterEach, expect, jest, test } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { MapWidget } from '@/components/dashboard/MapWidget';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
jest.mock('@/state/HomeDataProvider', () => ({
  useHomeData: () => ({
    rooms: [{ id: 'room', name: 'Room', geometry: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] }],
    devices: [],
    loading: false,
    offline: false,
  }),
}));

afterEach(() => { jest.restoreAllMocks(); });

test('hides the decorative map from web accessibility without native-only DOM props', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  const { getByTestId } = await render(<MapWidget settings={{}} />);
  const svg = getByTestId('home-map-preview-graphic', { includeHiddenElements: true });
  expect(svg.props['aria-hidden']).toBe(true);
  expect(svg.props.accessibilityElementsHidden).toBeUndefined();
  expect(svg.props.importantForAccessibility).toBeUndefined();
});

test('hides the decorative map from native accessibility', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const { getByTestId } = await render(<MapWidget settings={{}} />);
  const svg = getByTestId('home-map-preview-graphic', { includeHiddenElements: true });
  expect(svg.props.accessibilityElementsHidden).toBe(true);
  expect(svg.props.importantForAccessibility).toBe('no');
});

import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { HomeDataProvider, useHomeData } from '@/state/HomeDataProvider';

const mockGetWeather = jest.fn(async (_params: Record<string, unknown>) => ({ success: true, data: { current: {} } }));
jest.mock('@/state/SessionProvider', () => ({
  useSession: () => ({ status: 'needs-server', client: { getWeather: mockGetWeather }, markUnauthorized: jest.fn() }),
}));

function Probe({ settings }: { settings: Record<string, unknown> }) {
  const { getWeather } = useHomeData();
  return <Pressable accessibilityRole="button" onPress={() => void getWeather(settings)}><Text>Load weather</Text></Pressable>;
}

beforeEach(() => { mockGetWeather.mockClear(); });

test('weather uses the city when saved coordinates are invalid', async () => {
  await render(<HomeDataProvider><Probe settings={{ lat: null, lon: '', city: 'Budapest' }} /></HomeDataProvider>);
  await fireEvent.press(screen.getByText('Load weather'));
  await waitFor(() => expect(mockGetWeather).toHaveBeenCalledWith({ city: 'Budapest' }));
});

test('weather accepts zero coordinates and does not request an empty location', async () => {
  const view = await render(<HomeDataProvider><Probe settings={{ lat: 0, lon: 0 }} /></HomeDataProvider>);
  await fireEvent.press(screen.getByText('Load weather'));
  await waitFor(() => expect(mockGetWeather).toHaveBeenCalledWith({ lat: 0, lon: 0 }));
  mockGetWeather.mockClear();
  await view.rerender(<HomeDataProvider><Probe settings={{ lat: null, lon: null }} /></HomeDataProvider>);
  await fireEvent.press(screen.getByText('Load weather'));
  expect(mockGetWeather).not.toHaveBeenCalled();
});

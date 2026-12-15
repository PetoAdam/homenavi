import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';

import { HomeDataProvider, useHomeData } from '@/state/HomeDataProvider';

const okList = async () => ({ success: true, data: [] });
const mockDashboard = jest.fn<() => Promise<any>>();
const mockMarkUnauthorized = jest.fn();
const mockClient = {
  listDevices: okList, listErsDevices: okList, listErsGroups: okList, listErsRooms: okList,
  listErsTags: okList, getDashboard: mockDashboard, getWidgetCatalog: okList,
  listWorkflows: async () => ({ success: true, data: { workflows: [] } }),
  getIntegrationRegistry: async () => ({ success: true, data: { integrations: [] } }),
  updateDashboard: async () => ({ success: false, status: 409 }),
};
jest.mock('@/state/SessionProvider', () => ({
  useSession: () => ({ status: 'ready', client: mockClient, markUnauthorized: mockMarkUnauthorized }),
}));

function Probe() {
  const { dashboard, saveDashboardDoc } = useHomeData();
  const [message, setMessage] = useState('');
  return (
    <>
      <Text>{dashboard ? 'Dashboard ready' : 'Loading'}</Text>
      <Pressable accessibilityRole="button" onPress={() => void saveDashboardDoc({ items: [] }).then((result) => setMessage(result.error || 'Saved'))}><Text>Save</Text></Pressable>
      <Text>{message}</Text>
    </>
  );
}

beforeEach(() => {
  mockDashboard.mockReset();
  mockDashboard.mockResolvedValueOnce({ success: true, data: { layout_version: 1, doc: { items: [] } } });
});

test('reports when reloading the latest dashboard after a conflict fails', async () => {
  mockDashboard.mockResolvedValueOnce({ success: false, status: 503, error: 'Unavailable' });
  await render(<HomeDataProvider><Probe /></HomeDataProvider>);
  await screen.findByText('Dashboard ready');
  await fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(screen.getByText(/latest version could not be loaded/)).toBeTruthy());
});

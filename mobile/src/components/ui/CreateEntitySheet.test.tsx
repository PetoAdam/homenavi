import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createDemoClient } from '@/demo/demoClient';
import { CreateEntitySheet } from './CreateEntitySheet';

let mockClient = createDemoClient();
const mockRefresh = jest.fn(async () => {});
const mockDevice = { key: 'lamp', ersId: 'ers-lamp', name: 'Lamp', raw: { device_id: 'zigbee/lamp', capabilities: [{ id: 'on', property: 'on', value_type: 'boolean', access: { write: true } }] } };
jest.mock('@/state/SessionProvider', () => ({ useSession: () => ({ client: mockClient, profile: { demo: true, baseUrl: 'demo://homenavi' } }) }));
jest.mock('@/state/HomeDataProvider', () => ({ useHomeData: () => ({ devices: [mockDevice], rawDevices: [], offline: false, refresh: mockRefresh }) }));
jest.mock('@/components/ui/Sheet', () => ({ Sheet: ({ visible, children }: any) => visible ? children : null }));

beforeEach(() => { mockClient = createDemoClient(); mockRefresh.mockClear(); });

test('creates a group with selected registered devices', async () => {
  const close = jest.fn();
  await render(<CreateEntitySheet kind="group" visible onClose={close} />);
  await fireEvent.changeText(screen.getByLabelText('group name'), 'Reading');
  await fireEvent.press(screen.getByText('Lamp'));
  await fireEvent.press(screen.getByText('Create group'));
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  const group = (await mockClient.listErsGroups()).data.find((item: any) => item.name === 'Reading');
  expect(group.device_ids).toEqual(['ers-lamp']);
});

test('creates a disabled manual automation using a real capability target', async () => {
  const close = jest.fn();
  await render(<CreateEntitySheet kind="automation" visible onClose={close} />);
  await fireEvent.changeText(screen.getByLabelText('automation name'), 'Morning');
  await fireEvent.press(screen.getByText('Lamp'));
  await fireEvent.press(screen.getByText('Create automation'));
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  const workflow = (await mockClient.listWorkflows()).data.workflows.find((item: any) => item.name === 'Morning');
  expect(workflow.enabled).toBe(false);
  expect(workflow.definition.nodes[1].data).toMatchObject({ targets: { ids: ['zigbee/lamp'] }, capability_id: 'on', args: { on: true } });
});

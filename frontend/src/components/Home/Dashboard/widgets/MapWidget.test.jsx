// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import MapWidget from './MapWidget';

const fixtures = vi.hoisted(() => ({
  navigate: vi.fn(),
  devices: ['A', 'B', 'C'].map((name) => ({ id: name, name, online: true })),
}));

vi.mock('react-router-dom', async (importOriginal) => ({
  ...await importOriginal(),
  useNavigate: () => fixtures.navigate,
}));
vi.mock('../../../../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'resident' }, accessToken: 'token', bootstrapping: false }),
}));
vi.mock('../../../../hooks/useDeviceHubDevices', () => ({
  default: () => ({ devices: [], loading: false }),
}));
vi.mock('../../../../hooks/useErsInventory', () => ({
  default: () => ({ devices: fixtures.devices, rooms: [], loading: false }),
}));
vi.mock('../../../Map/mapHydrate', () => ({
  mergeRoomsFromErs: () => ({ rooms: [{ id: 'room', points: [{ x: 24, y: 24 }, { x: 376, y: 24 }, { x: 376, y: 176 }, { x: 24, y: 176 }] }] }),
  mergeDevicePlacementsFromErs: () => ({ devicePlacements: { A: { x: 100, y: 100 }, B: { x: 121, y: 100 }, C: { x: 144, y: 100 } } }),
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fixtures.navigate.mockReset();
});

it('clusters only markers within 22 pixels and separates them as the preview grows', async () => {
  vi.useFakeTimers();
  let width = 400;
  let onResize;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback) { onResize = callback; }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(callback, 0));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({
    width, height: width / 2, x: 0, y: 0, top: 0, left: 0, right: width, bottom: width / 2,
  }));
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<MapWidget instanceId="map" />));
    await act(async () => vi.advanceTimersByTimeAsync(200));
    const cluster = container.querySelector('.map-widget__cluster');
    expect(cluster?.getAttribute('aria-label')).toBe('2 devices: A, B. Open map');
    expect(container.querySelector('.map-widget__device-label')?.textContent).toContain('C');
    await act(async () => cluster.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(fixtures.navigate).toHaveBeenCalledWith('/map');

    width = 800;
    await act(async () => {
      onResize();
      await vi.advanceTimersByTimeAsync(20);
    });
    expect(container.querySelectorAll('.map-widget__cluster')).toHaveLength(0);
    expect(container.querySelectorAll('.map-widget__device')).toHaveLength(3);
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

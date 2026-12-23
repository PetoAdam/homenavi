import { describe, expect, it } from 'vitest';
import { clusterMapDevices } from './clusterMapDevices';

describe('map device clustering', () => {
  it('groups nearby devices at preview scale and separates them when enlarged', () => {
    const devices = [
      { key: 'a', mapPosition: { x: 10, y: 10 } },
      { key: 'b', mapPosition: { x: 30, y: 10 } },
      { key: 'c', mapPosition: { x: 200, y: 10 } },
      { key: 'missing', mapPosition: null },
    ];
    const clusters = clusterMapDevices(devices, 1, false);
    expect(clusters.map((cluster) => cluster.devices.map((device) => device.key))).toEqual([['a', 'b'], ['c']]);
    expect(clusterMapDevices(devices, 3, false)).toHaveLength(3);
    expect(clusterMapDevices(devices, 0, false)).toEqual([]);
  });
});

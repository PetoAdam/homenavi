import { expect, test } from '@jest/globals';

import { clusterMapDevices } from './clusterMapDevices';

test('groups overlapping markers and separates them as the map is enlarged', () => {
  const devices = [
    { key: 'a', mapPosition: { x: 10, y: 10 } },
    { key: 'b', mapPosition: { x: 30, y: 10 } },
    { key: 'c', mapPosition: { x: 200, y: 10 } },
  ];
  const compact = clusterMapDevices(devices, 1, false);
  expect(compact).toHaveLength(2);
  expect(compact[0].devices.map((device) => device.key)).toEqual(['a', 'b']);
  expect(clusterMapDevices(devices, 3, false)).toHaveLength(3);
  expect(clusterMapDevices(devices, 3, true)).toHaveLength(2);
  expect(devices[0].mapPosition).toEqual({ x: 10, y: 10 });
});

test('ignores invalid positions and merges transitive overlaps', () => {
  const devices = [
    { key: 'a', mapPosition: { x: 0, y: 0 } },
    { key: 'b', mapPosition: { x: 30, y: 0 } },
    { key: 'c', mapPosition: { x: 50, y: 0 } },
    { key: 'invalid', mapPosition: { x: NaN, y: 0 } },
  ];
  expect(clusterMapDevices(devices, 1, false)[0].devices).toHaveLength(3);
});

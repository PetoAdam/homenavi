import { expect, test } from '@jest/globals';

import { fitWidgetLayout } from './fitWidgetLayout';

test('expands content and moves only overlapping columns without changing the saved layout', () => {
  const items = [
    { instanceId: 'a', x: 0, y: 0, width: 1, height: 2 },
    { instanceId: 'b', x: 1, y: 0, width: 1, height: 2 },
    { instanceId: 'c', x: 0, y: 2, width: 2, height: 2 },
  ];
  expect(fitWidgetLayout(items, { a: 220 }, 50, 34)).toEqual([
    { ...items[0], height: 6 },
    items[1],
    { ...items[2], y: 6 },
  ]);
  expect(items[0].height).toBe(2);
  expect(items[2].y).toBe(2);
});

test('fits content in either direction and ignores invalid measurements', () => {
  const items = [{ instanceId: 'a', x: 0, y: 0, width: 1, height: 5 }];
  expect(fitWidgetLayout(items, { a: 20 }, 50, 34)[0].height).toBe(2);
  expect(fitWidgetLayout(items, { a: NaN }, 50, 34)).toEqual(items);
});

test('caps empty space in single-device and group cards without altering stored dimensions', () => {
  const items = [
    { instanceId: 'device', widgetType: 'homenavi.device', x: 0, y: 0, width: 1, height: 10 },
    { instanceId: 'group', widgetType: 'homenavi.group.controls', x: 0, y: 10, width: 1, height: 10 },
  ];
  const fitted = fitWidgetLayout(items, { device: 100, group: 100 }, 50, 34);
  expect(fitted.map((item) => item.height)).toEqual([3, 3]);
  expect(fitted[1].y).toBe(3);
  expect(items.map((item) => item.height)).toEqual([10, 10]);
});

test('respects an explicitly resized compact card while still fitting its content', () => {
  const items = [{ instanceId: 'device', widgetType: 'homenavi.device', explicitHeight: true, x: 0, y: 0, width: 1, height: 7 }];
  expect(fitWidgetLayout(items, { device: 100 }, 50, 34)[0].height).toBe(7);
});

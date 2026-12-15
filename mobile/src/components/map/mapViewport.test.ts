import { expect, test } from '@jest/globals';

import { clampMapOffset, mapFrame, pinchMapOffset } from './mapViewport';

test('zoom expands the map frame and keeps the pinch focal point stationary', () => {
  const geometry = { width: 358, height: 320, mapWidth: 358, mapHeight: 180 };
  const initial = mapFrame(geometry, 1, { x: 0, y: 0 });
  const offset = pinchMapOffset(geometry, 2.2, 1, { x: 0, y: 0 }, { x: 41, y: 0 }, { x: 41, y: 0 });
  const zoomed = mapFrame(geometry, 2.2, offset);
  expect(zoomed.width).toBeCloseTo(initial.width * 2.2);
  expect(zoomed.height).toBeCloseTo(initial.height * 2.2);
  expect(zoomed.left + ((220 - initial.left) / initial.width) * zoomed.width).toBeCloseTo(220);
  expect(zoomed).not.toHaveProperty('transform');
});

test('panning is bounded and cannot move an unzoomed map outside the viewport', () => {
  const geometry = { width: 358, height: 320, mapWidth: 358, mapHeight: 180 };
  expect(clampMapOffset(geometry, 1, 200, -200)).toEqual({ x: 0, y: 0 });
  expect(clampMapOffset(geometry, 2, 500, -500)).toEqual({ x: 179, y: -20 });
});

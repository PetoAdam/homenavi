import { expect, test } from '@jest/globals';

import { clampMapOffset, focusMapRoom, mapFrame, pinchMapOffset } from './mapViewport';

test('focuses a small room within the map viewport', () => {
  const geometry = { width: 300, height: 300, mapWidth: 300, mapHeight: 150 };
  const result = focusMapRoom(geometry, { minX: 0, minY: 0, width: 600, height: 300 }, [{ x: 450, y: 50 }, { x: 550, y: 50 }, { x: 550, y: 150 }], 6);
  expect(result.zoom).toBeGreaterThan(1);
  expect(result.zoom).toBeLessThanOrEqual(6);
  expect(result.x).toBeLessThan(0);
});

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

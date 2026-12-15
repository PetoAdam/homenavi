export type MapGeometry = { width: number; height: number; mapWidth: number; mapHeight: number };
export type MapOffset = { x: number; y: number };

export function clampMapOffset(geometry: MapGeometry, zoom: number, x: number, y: number): MapOffset {
  'worklet';
  const maxX = Math.max(0, (geometry.mapWidth * zoom - geometry.width) / 2);
  const maxY = Math.max(0, (geometry.mapHeight * zoom - geometry.height) / 2);
  return { x: maxX ? Math.max(-maxX, Math.min(maxX, x)) : 0, y: maxY ? Math.max(-maxY, Math.min(maxY, y)) : 0 };
}

export function mapFrame(geometry: MapGeometry, zoom: number, offset: MapOffset) {
  'worklet';
  const width = geometry.mapWidth * zoom;
  const height = geometry.mapHeight * zoom;
  return { width, height, left: (geometry.width - width) / 2 + offset.x, top: (geometry.height - height) / 2 + offset.y };
}

export function pinchMapOffset(geometry: MapGeometry, zoom: number, startZoom: number, start: MapOffset, focal: MapOffset, currentFocal: MapOffset): MapOffset {
  'worklet';
  return clampMapOffset(
    geometry,
    zoom,
    currentFocal.x - (focal.x - start.x) * zoom / startZoom,
    currentFocal.y - (focal.y - start.y) * zoom / startZoom,
  );
}

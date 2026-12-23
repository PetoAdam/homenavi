type Point = { x: number; y: number };
type PositionedDevice = { key: string; mapPosition: Point | null };
export type DeviceCluster<T> = { key: string; x: number; y: number; devices: T[] };

export function clusterMapDevices<T extends PositionedDevice>(devices: T[], pixelsPerUnit: number, expanded: boolean): DeviceCluster<T>[] {
  if (!Number.isFinite(pixelsPerUnit) || pixelsPerUnit <= 0) return [];
  const clusters: DeviceCluster<T>[] = devices.flatMap((device) => {
    const point = device.mapPosition;
    return point && Number.isFinite(point.x) && Number.isFinite(point.y) ? [{ key: device.key, x: point.x, y: point.y, devices: [device] }] : [];
  });
  const width = expanded ? 168 : 44;
  const height = expanded ? 84 : 44;
  for (let index = 0; index < clusters.length; index += 1) {
    for (let other = index + 1; other < clusters.length;) {
      const current = clusters[index], next = clusters[other];
      if (Math.abs(current.x - next.x) * pixelsPerUnit < width && Math.abs(current.y - next.y) * pixelsPerUnit < height) {
        const total = current.devices.length + next.devices.length;
        current.x = (current.x * current.devices.length + next.x * next.devices.length) / total;
        current.y = (current.y * current.devices.length + next.y * next.devices.length) / total;
        current.devices.push(...next.devices);
        current.key = current.devices.map((device) => device.key).sort().join('|');
        clusters.splice(other, 1);
        index = -1;
        break;
      }
      other += 1;
    }
  }
  return clusters;
}

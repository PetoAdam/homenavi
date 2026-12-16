type WidgetPlacement = { instanceId: string; x: number; y: number; width: number; height: number; widgetType?: string; explicitHeight?: boolean };

export function fitWidgetLayout<T extends WidgetPlacement>(items: T[], contentHeights: Record<string, number>, rowHeight: number, cardInsets: number): T[] {
  const placed: T[] = [];
  const originalBottoms = new Map<string, number>();
  for (const item of items) {
    const measured = contentHeights[item.instanceId];
    const minimum = Number.isFinite(measured) && measured > 0 ? Math.ceil((measured + cardInsets) / rowHeight) : 0;
    const height = minimum ? (item.explicitHeight ? Math.max(item.height, minimum) : minimum) : item.height;
    const predecessors = placed.filter((prior) => item.x < prior.x + prior.width && prior.x < item.x + item.width);
    const previousOriginalBottom = predecessors.reduce((bottom, prior) => Math.max(bottom, originalBottoms.get(prior.instanceId) || 0), 0);
    const previousBottom = predecessors.reduce((bottom, prior) => Math.max(bottom, prior.y + prior.height), 0);
    const y = predecessors.length ? previousBottom + Math.max(0, item.y - previousOriginalBottom) : item.y;
    placed.push({ ...item, y, height });
    originalBottoms.set(item.instanceId, item.y + item.height);
  }
  return placed;
}

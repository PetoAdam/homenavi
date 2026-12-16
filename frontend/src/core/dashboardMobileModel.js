import { buildDenseLayout, DASHBOARD_COLUMN_MODES, getColumnCount, parseDashboardDocShape, serializeDashboardDoc } from '../components/Home/Dashboard/dashboardLayoutModel';
import { LOCAL_WIDGET_CATALOG } from './widgetCatalog';

// Mobile dashboard helpers edit the active column layout without rewriting other modes.

const MOBILE_MODE = '1';

function list(value) {
  return Array.isArray(value) ? value : [];
}

function parseDoc(dashboard) {
  let doc = dashboard?.doc;
  if (typeof doc === 'string') {
    try {
      doc = JSON.parse(doc);
    } catch {
      doc = {};
    }
  }
  return parseDashboardDocShape(doc);
}

function sortByPosition(left, right) {
  return (left.y || 0) - (right.y || 0) || (left.x || 0) - (right.x || 0);
}

export function getMobileDashboardItems(dashboard, columnMode = MOBILE_MODE) {
  const doc = parseDoc(dashboard);
  const mobileLayout = list(doc.layoutsByCols[columnMode]);
  const fallbackLayout = list(doc.layoutsByCols['2']).length ? doc.layoutsByCols['2'] : list(doc.layoutsByCols['3']).length ? doc.layoutsByCols['3'] : doc.layoutsByCols['4'];
  const layout = mobileLayout.length ? mobileLayout : list(fallbackLayout);
  const position = new Map(layout.slice().sort(sortByPosition).map((item, index) => [item.i, index]));
  const items = list(doc.items)
    .filter((item) => item?.instance_id && item.enabled !== false)
    .map((item, index) => ({
      instanceId: item.instance_id,
      widgetType: item.widget_type,
      settings: item.settings || {},
      order: position.has(item.instance_id) ? position.get(item.instance_id) : layout.length + index,
      height: layout.find((entry) => entry.i === item.instance_id)?.h || 4,
      ...(layout.find((entry) => entry.i === item.instance_id)?.mobile_height_explicit === true ? { explicitHeight: true } : {}),
      width: Math.max(1, Math.min(getColumnCount(columnMode), layout.find((entry) => entry.i === item.instance_id)?.w || 1)),
    }))
    .sort((left, right) => left.order - right.order);
  const effective = mobileLayout.length
    ? mobileLayout
    : packLayout(items.map((item) => item.instanceId), [], items, columnMode);
  const byId = new Map(effective.map((entry) => [entry.i, entry]));
  let bottom = effective.reduce((max, entry) => Math.max(max, (entry.y || 0) + (entry.h || 4)), 0);
  return items.map((item, order) => {
    const position = byId.get(item.instanceId);
    if (!position) {
      const y = bottom;
      bottom += item.height;
      return { ...item, order, x: 0, y };
    }
    return { ...item, order, x: Math.max(0, Math.min(getColumnCount(columnMode) - item.width, position.x || 0)), y: Math.max(0, position.y || 0) };
  });
}

function stackMobileLayout(orderedIds, previousLayout, items) {
  const byId = new Map(list(previousLayout).map((item) => [item.i, item]));
  let y = 0;
  return orderedIds.map((id) => {
    const previous = byId.get(id) || {};
    const h = Number.isFinite(previous.h) ? previous.h : (items.find((item) => item.instanceId === id)?.height || 4);
    const next = { ...previous, i: id, x: 0, y, w: 1, h };
    y += h;
    return next;
  });
}

function packLayout(orderedIds, previousLayout, items, mode) {
  const cols = getColumnCount(mode);
  if (cols === 1) return stackMobileLayout(orderedIds, previousLayout, items);
  const byId = new Map(list(previousLayout).map((item) => [item.i, item]));
  let x = 0, y = 0, rowHeight = 0;
  return orderedIds.map((id) => {
    const previous = byId.get(id) || {};
    const item = items.find((entry) => entry.instanceId === id);
    const w = Math.max(1, Math.min(cols, Number(previous.w) || item?.width || 1));
    const h = Math.max(2, Number(previous.h) || item?.height || 4);
    if (x + w > cols) { x = 0; y += rowHeight; rowHeight = 0; }
    const next = { ...previous, i: id, x, y, w, h };
    x += w;
    rowHeight = Math.max(rowHeight, h);
    return next;
  });
}

function retainOtherPlacements(packed, previousLayout) {
  const ids = new Set(packed.map((entry) => entry.i));
  return [...packed, ...list(previousLayout).filter((entry) => !ids.has(entry.i))];
}

export function reorderMobileDashboard(dashboard, orderedIds, columnMode = MOBILE_MODE) {
  const doc = parseDoc(dashboard);
  const mode = DASHBOARD_COLUMN_MODES.includes(String(columnMode)) ? String(columnMode) : MOBILE_MODE;
  const items = getMobileDashboardItems(dashboard, mode);
  const known = new Set(items.map((item) => item.instanceId));
  const ids = orderedIds.filter((id) => known.has(id));
  items.forEach((item) => { if (!ids.includes(item.instanceId)) ids.push(item.instanceId); });
  return serializeDashboardDoc({
    ...doc,
    layoutsByCols: { ...doc.layoutsByCols, [mode]: retainOtherPlacements(packLayout(ids, doc.layoutsByCols[mode], items, mode), doc.layoutsByCols[mode]) },
  });
}

export function moveMobileWidget(dashboard, instanceId, delta, columnMode = MOBILE_MODE) {
  const ids = getMobileDashboardItems(dashboard, columnMode).map((item) => item.instanceId);
  const from = ids.indexOf(instanceId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return serializeDashboardDoc(parseDoc(dashboard));
  const [moved] = ids.splice(from, 1);
  ids.splice(to, 0, moved);
  return reorderMobileDashboard(dashboard, ids, columnMode);
}

export function resizeMobileWidget(dashboard, instanceId, dimension, delta, columnMode = MOBILE_MODE, displayHeight) {
  const mode = DASHBOARD_COLUMN_MODES.includes(String(columnMode)) ? String(columnMode) : MOBILE_MODE;
  const doc = parseDoc(dashboard);
  const items = getMobileDashboardItems(dashboard, mode);
  if (!items.some((item) => item.instanceId === instanceId) || !['w', 'h'].includes(dimension)) return serializeDashboardDoc(doc);
  const layout = packLayout(items.map((item) => item.instanceId), doc.layoutsByCols[mode], items, mode);
  const updated = layout.map((entry) => {
    if (entry.i !== instanceId) return entry;
    const min = dimension === 'w' ? Math.max(1, Number(entry.minW) || 1) : Math.max(2, Number(entry.minH) || 2);
    const max = dimension === 'w' ? getColumnCount(mode) : 20;
    const base = dimension === 'h' && !entry.mobile_height_explicit && Number.isFinite(displayHeight) ? displayHeight : entry[dimension];
    return { ...entry, [dimension]: Math.max(Math.min(min, max), Math.min(max, base + delta)), ...(dimension === 'h' ? { mobile_height_explicit: true } : {}) };
  });
  return serializeDashboardDoc({ ...doc, layoutsByCols: { ...doc.layoutsByCols, [mode]: retainOtherPlacements(packLayout(items.map((item) => item.instanceId), updated, items, mode), doc.layoutsByCols[mode]) } });
}

export function smartLayoutMobileDashboard(dashboard, catalog, columnMode = MOBILE_MODE, options = {}) {
  const mode = DASHBOARD_COLUMN_MODES.includes(String(columnMode)) ? String(columnMode) : MOBILE_MODE;
  const doc = parseDoc(dashboard);
  const items = getMobileDashboardItems(dashboard, mode);
  const previous = list(doc.layoutsByCols[mode]);
  const source = items.map((item) => ({
    ...(previous.find((entry) => entry.i === item.instanceId) || {}),
    i: item.instanceId, x: item.x, y: item.y, w: item.width, h: item.height,
  }));
  const meta = (type) => list(catalog).find((entry) => entry?.id === type) || LOCAL_WIDGET_CATALOG.find((entry) => entry.id === type);
  const widgetTypeByInstanceId = new Map(items.map((item) => [item.instanceId, item.widgetType]));
  const defaultHeightByInstanceId = new Map(items.map((item) => {
    const entry = meta(item.widgetType);
    const explicit = entry?.default_height ?? entry?.defaultHeight;
    const hint = String(entry?.default_size_hint || entry?.defaultSizeHint || '').toLowerCase();
    const height = explicit != null ? Math.max(1, Math.min(10, Math.round(Number(explicit) || 4))) : ({ sm: 3, md: 5, lg: 7 }[hint] || 4);
    return [item.instanceId, height];
  }));
  const preferredWidthForType = (type, cols) => {
    const entry = meta(type);
    const spans = entry?.preferred_span_by_cols || entry?.preferredSpanByCols;
    const width = Number(spans?.[String(cols)]);
    if (Number.isFinite(width) && width > 0) return Math.round(width);
    return ['homenavi.weather', 'homenavi.map', 'homenavi.device.graph', 'homenavi.group.controls'].includes(type) && cols >= 2 ? 2 : 1;
  };
  const packed = buildDenseLayout({
    sourceLayout: source,
    instanceIds: items.map((item) => item.instanceId),
    columnMode: mode,
    widgetTypeByInstanceId,
    preferredWidthForType,
    defaultHeightByInstanceId,
    resizeWidths: false,
    resizeHeights: false,
    reorganize: options.reorganize !== false,
    growWidths: options.growWidths === true,
    shrinkWidths: options.shrinkWidths === true,
    growHeights: options.growHeights === true,
    shrinkHeights: options.shrinkHeights === true,
  });
  return serializeDashboardDoc({ ...doc, layoutsByCols: { ...doc.layoutsByCols, [mode]: retainOtherPlacements(packed, previous) } });
}

export function removeDashboardWidget(dashboard, instanceId) {
  const doc = parseDoc(dashboard);
  const layoutsByCols = Object.fromEntries(DASHBOARD_COLUMN_MODES.map((mode) => [mode, list(doc.layoutsByCols[mode]).filter((item) => item.i !== instanceId)]));
  return serializeDashboardDoc({ ...doc, items: list(doc.items).filter((item) => item?.instance_id !== instanceId), layoutsByCols });
}

export function addDashboardWidget(dashboard, catalogEntry, instanceId) {
  const doc = parseDoc(dashboard);
  const widgetType = catalogEntry?.id;
  if (!widgetType || !instanceId) return serializeDashboardDoc(doc);
  const height = Number.isFinite(Number(catalogEntry.default_height)) ? Number(catalogEntry.default_height) : 4;
  const layoutsByCols = Object.fromEntries(DASHBOARD_COLUMN_MODES.map((mode) => {
    const layout = list(doc.layoutsByCols[mode]);
    const cols = getColumnCount(mode);
    const span = Number(catalogEntry.preferred_span_by_cols?.[mode]) || 1;
    const bottom = layout.reduce((max, item) => Math.max(max, (item.y || 0) + (item.h || 1)), 0);
    return [mode, [...layout, { i: instanceId, x: 0, y: bottom, w: Math.max(1, Math.min(cols, span)), h: height }]];
  }));
  return serializeDashboardDoc({
    ...doc,
    items: [...list(doc.items), { instance_id: instanceId, widget_type: widgetType, enabled: true, settings: {} }],
    layoutsByCols,
  });
}

export function formatFreshness(timestamp, now = Date.now()) {
  const time = timestamp instanceof Date ? timestamp.getTime() : typeof timestamp === 'number' ? timestamp : Date.parse(String(timestamp || ''));
  if (!Number.isFinite(time) || time <= 0) return 'Last update unknown';
  const seconds = Math.max(0, Math.round((now - time) / 1000));
  if (seconds < 45) return 'Updated just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `Updated ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Updated ${hours} h ago`;
  return `Updated ${Math.round(hours / 24)} d ago`;
}

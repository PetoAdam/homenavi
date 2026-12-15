import WeatherWidget from './widgets/WeatherWidget';
import DeviceWidget from './widgets/DeviceWidget';
import DeviceGraphWidget from './widgets/DeviceGraphWidget';
import MapWidget from './widgets/MapWidget';
import AutomationWidget from './widgets/AutomationWidget';
import MultiDeviceWidget from './widgets/MultiDeviceWidget';
import GroupControlsWidget from './widgets/GroupControlsWidget';
import { LOCAL_WIDGET_CATALOG } from '../../../core/widgetCatalog';

export function clampWidgetHeight(h) {
  const n = Number(h);
  if (!Number.isFinite(n)) return 4;
  return Math.max(1, Math.min(10, Math.round(n)));
}

const WIDGET_RENDERERS = {
  'homenavi.weather': WeatherWidget,
  'homenavi.device': DeviceWidget,
  'homenavi.device.graph': DeviceGraphWidget,
  'homenavi.device.multi': MultiDeviceWidget,
  'homenavi.group.controls': GroupControlsWidget,
  'homenavi.map': MapWidget,
  'homenavi.automation.manual_trigger': AutomationWidget,
};

export function getWidgetComponent(widgetType) {
  return WIDGET_RENDERERS[widgetType] || null;
}

export function listLocalWidgetCatalog() {
  return LOCAL_WIDGET_CATALOG.slice();
}

function findCatalogEntry(widgetType, catalog) {
  const type = (widgetType || '').toString();
  if (!type) return null;

  const fromRemote = Array.isArray(catalog) ? catalog.find((w) => w?.id === type) : null;
  if (fromRemote) return fromRemote;

  return LOCAL_WIDGET_CATALOG.find((w) => w.id === type) || null;
}

export function getWidgetTypeMeta(widgetType, catalog) {
  return findCatalogEntry(widgetType, catalog);
}

export function getWidgetDefaultHeight(widgetType, catalog) {
  const meta = findCatalogEntry(widgetType, catalog);
  const metaHeight = meta?.default_height ?? meta?.defaultHeight;
  if (metaHeight !== undefined) return clampWidgetHeight(metaHeight);

  const sizeHint = (meta?.default_size_hint || meta?.defaultSizeHint || '').toString().toLowerCase();
  if (sizeHint) {
    // Rough mapping to grid rows (ROW_HEIGHT based).
    if (sizeHint === 'sm') return 3;
    if (sizeHint === 'md') return 5;
    if (sizeHint === 'lg') return 7;
  }

  // Back-compat: if metadata isn't available yet, fall back to component defaults.
  const C = WIDGET_RENDERERS[widgetType];
  if (!C) return 4;
  return clampWidgetHeight(C.defaultHeight);
}

export function getWidgetPreferredWidth(widgetType, catalog, columnMode) {
  const meta = findCatalogEntry(widgetType, catalog);
  const spans = meta?.preferred_span_by_cols || meta?.preferredSpanByCols;
  if (spans && Object.prototype.hasOwnProperty.call(spans, columnMode)) {
    const n = Number(spans[columnMode]);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }

  const cols = Number.parseInt(String(columnMode), 10);
  if (widgetType === 'homenavi.weather' || widgetType === 'homenavi.map' || widgetType === 'homenavi.device.graph' || widgetType === 'homenavi.group.controls') {
    return Number.isFinite(cols) && cols >= 2 ? 2 : 1;
  }

  return 1;
}

export function listKnownWidgetTypes(catalog) {
  const list = Array.isArray(catalog) ? catalog : LOCAL_WIDGET_CATALOG;
  return list.map((w) => w?.id).filter(Boolean);
}

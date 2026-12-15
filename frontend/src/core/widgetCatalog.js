// Platform-neutral first-party widget metadata shared by web and mobile dashboards.
// Temporary local catalog for first-party widgets.
// Later, this should be replaced/augmented by GET /api/widgets/catalog.
export const LOCAL_WIDGET_CATALOG = [
  {
    id: 'homenavi.weather',
    display_name: 'Weather',
    description: 'Current weather and forecast.',
    default_height: 5,
    preferred_span_by_cols: { '4': 2, '3': 2, '2': 2, '1': 1 },
    source: 'first_party',
    verified: true,
  },
  {
    id: 'homenavi.map',
    display_name: 'Map',
    description: 'Home map and device locations.',
    default_height: 5,
    preferred_span_by_cols: { '4': 2, '3': 2, '2': 2, '1': 1 },
    source: 'first_party',
    verified: true,
  },
  {
    id: 'homenavi.device',
    display_name: 'Device',
    description: 'A single device tile.',
    default_height: 4,
    preferred_span_by_cols: { '4': 1, '3': 1, '2': 1, '1': 1 },
    source: 'first_party',
    verified: true,
  },
  {
    id: 'homenavi.device.graph',
    display_name: 'Device Graph',
    description: 'Graph a device metric over time.',
    default_height: 5,
    preferred_span_by_cols: { '4': 2, '3': 2, '2': 2, '1': 1 },
    source: 'first_party',
    verified: true,
  },
  {
    id: 'homenavi.device.multi',
    display_name: 'Quick Controls',
    description: 'Toggle multiple devices from one widget.',
    default_height: 4,
    preferred_span_by_cols: { '4': 1, '3': 1, '2': 1, '1': 1 },
    source: 'first_party',
    verified: true,
  },
  {
    id: 'homenavi.group.controls',
    display_name: 'Group Controls',
    description: 'Toggle grouped devices together.',
    default_height: 4,
    preferred_span_by_cols: { '4': 2, '3': 2, '2': 2, '1': 1 },
    source: 'first_party',
    verified: true,
  },
  {
    id: 'homenavi.automation.manual_trigger',
    display_name: 'Automation',
    description: 'Manually trigger an automation workflow.',
    default_height: 3,
    preferred_span_by_cols: { '4': 1, '3': 1, '2': 1, '1': 1 },
    source: 'first_party',
    verified: true,
  },
];

export function listLocalWidgetCatalog() {
  return LOCAL_WIDGET_CATALOG.slice();
}

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#${name}"></use></svg>`;
const devices = [
  { id: 'lamp', name: 'Living room lamp', room: 'Living room', protocol: 'Zigbee', tags: ['Lighting'], icon: 'bulb', tone: 'warm', on: true, detail: 'Dimmable light', brightness: 75, colorTemp: 2700, favorites: [{ label: 'Brightness', key: 'brightness', unit: '%', requiresOn: true }, { label: 'Color temp', key: 'colorTemp', unit: ' K' }] },
  { id: 'pendant', name: 'Kitchen pendant', room: 'Kitchen', protocol: 'Zigbee', tags: ['Lighting', 'Kitchen'], icon: 'bulb', tone: 'warm', on: false, detail: 'Dimmable light', brightness: 65, colorTemp: 3000, favorites: [{ label: 'Brightness', key: 'brightness', unit: '%', requiresOn: true }, { label: 'Color temp', key: 'colorTemp', unit: ' K' }] },
  { id: 'plug', name: 'Coffee corner', room: 'Kitchen', protocol: 'Wi-Fi', tags: ['Kitchen'], icon: 'plug', tone: '', on: true, detail: 'Smart plug', favorites: [{ label: 'Power', value: '48 W', offValue: '0 W' }, { label: 'Energy today', value: '0.4 kWh' }] },
  { id: 'speaker', name: 'Living room speaker', room: 'Living room', protocol: 'Wi-Fi', tags: ['Media'], icon: 'music', tone: 'blue', on: false, unavailable: true, detail: 'Speaker', favorites: [{ label: 'Volume', value: '35%', requiresOn: true }, { label: 'Source', value: 'Living room' }] },
  { id: 'accent', name: 'Accent light', room: 'Living room', protocol: 'Zigbee', tags: ['Lighting'], icon: 'bulb', tone: 'warm', on: false, detail: 'Dimmable light', brightness: 40, favorites: [{ label: 'Brightness', key: 'brightness', unit: '%', requiresOn: true }, { label: 'Color', value: 'Warm white' }] },
];
const groups = [
  { id: 'living', name: 'Living room lights', icon: 'bulb', tone: 'warm', members: ['lamp', 'accent'] },
  { id: 'kitchen', name: 'Kitchen essentials', icon: 'plug', tone: '', members: ['pendant', 'plug'] },
];
const rooms = [
  { name: 'Living room', temperature: '21.5°' },
  { name: 'Kitchen', temperature: '20.8°' },
  { name: 'Bedroom', temperature: null },
];
const automations = [
  { id: 'morning', name: 'Good morning', description: 'Every day · 7:00 AM', trigger: 'Schedule', manual: true, tags: ['Daily'], last: 'Last ran today, 7:00 AM', enabled: true, steps: ['Turn on living room lights', 'Turn on coffee corner'] },
  { id: 'evening', name: 'Evening wind down', description: 'Every day · 6:30 PM', trigger: 'Schedule', manual: false, tags: ['Daily'], last: 'Last ran yesterday', enabled: true, steps: ['Dim living room lights', 'Set accent light to warm white'] },
  { id: 'away', name: 'Away from home', description: 'Manual trigger', trigger: 'Manual', manual: true, tags: ['Security'], last: 'Last ran 2 days ago', enabled: false, steps: ['Turn off lights', 'Turn off coffee corner'] },
];
const tabs = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'devices', label: 'Devices', icon: 'bulb' },
  { id: 'map', label: 'Map', icon: 'map' },
  { id: 'automations', label: 'Automations', icon: 'bolt' },
  { id: 'more', label: 'More', icon: 'dots' },
];
const widgetNames = {
  weather: 'Weather',
  controls: 'Quick controls',
  graph: 'Device graph',
  group: 'Group controls',
  map: 'Home map',
  automation: 'Automation',
};
const defaultWidgets = Object.keys(widgetNames);
function defaultFilters(tab) {
  if (tab === 'automations') return { search: '', status: 'All', trigger: 'All', tag: 'All', open: false };
  return { search: '', room: 'All', protocol: 'All', tag: 'All', ...(tab === 'devices' ? { power: 'All' } : {}), open: false };
}
const state = {
  tab: 'home', sheet: null, morePage: null, editing: false, addWidget: false, widgets: [...defaultWidgets], headerVisible: true, scenario: 'normal',
  authPage: null, server: '', discovery: false, connectionError: '', collection: 'devices', sheetKind: 'device', scenarioRevision: 0, selectedRoom: 'Living room',
  filters: { devices: defaultFilters('devices'), groups: defaultFilters('groups'), automations: defaultFilters('automations') },
};
const content = document.querySelector('#content');
const screen = document.querySelector('.screen');
const tabbar = document.querySelector('#tabs');
const overlay = document.querySelector('#sheet-overlay');
const sheet = document.querySelector('#sheet');
let returnFocusId = null;
let returnFocusAction = 'device-detail';
let toastTimer;
let lastScrollTop = 0;

function bubble(name, tone = '') {
  return `<span class="icon-bubble ${tone}">${icon(name)}</span>`;
}
function switchButton(type, id, checked, label, disabled = false) {
  return `<button type="button" class="switch" role="switch" aria-checked="${checked}" aria-label="${label}" data-action="${type}" data-id="${id}" ${disabled ? 'disabled' : ''}></button>`;
}
function groupButton(group, disabled = false) {
  const members = groupMembers(group);
  const on = members.filter(device => device.on).length;
  const status = on === 0 ? 'false' : on === members.length ? 'true' : 'mixed';
  return `<button type="button" class="switch group-switch" aria-pressed="${status}" aria-label="${group.name}: ${on} of ${members.length} on" data-action="toggle-group" data-id="${group.id}" ${disabled ? 'disabled' : ''}></button>`;
}
function groupSummary(group) {
  const members = groupMembers(group);
  return `${members.filter(device => device.on).length} of ${members.length} on`;
}
function deviceStatus(device) {
  if (device.unavailable) return 'Unavailable';
  if (state.scenario === 'offline') return 'Offline · last known';
  if (device.pending) return 'Updating…';
  if (device.error) return 'Update failed';
  return device.on ? 'On' : 'Off';
}
function deviceDisabled(device) {
  return state.scenario === 'offline' || device.unavailable || device.pending;
}
function favoriteValue(device, field) {
  if (device.unavailable) return '—';
  if (!device.on && field.offValue !== undefined) return field.offValue;
  if (!device.on && field.requiresOn) return '—';
  return field.key ? `${device[field.key]}${field.unit || ''}` : field.value;
}
function commandError(device) {
  return `<div class="device-error"><div class="error-copy" role="status">${icon('alert')}<span><strong>Command failed</strong><small>The last known state has not changed.</small></span></div><button class="state-link" data-action="toggle-device" data-id="${device.id}">Try again</button></div>`;
}
function deviceCard(device) {
  return `<article class="device-card">
    ${switchButton('toggle-device', device.id, device.on, `${device.name} power`, deviceDisabled(device))}
    <button class="card-open" data-action="device-detail" data-id="${device.id}"><span class="device-identity">${bubble(device.icon, device.tone)}<span><span class="card-name">${device.name}</span><span class="card-meta">${deviceStatus(device)} · ${device.room}</span></span></span><span class="favorite-fields">${device.favorites.map(field => `<span class="favorite-field"><span>${field.label}</span><strong>${favoriteValue(device, field)}</strong></span>`).join('')}</span><span class="card-more">View controls ${icon('chevron')}</span></button>
    ${device.error && state.scenario !== 'offline' ? commandError(device) : ''}
  </article>`;
}
function topLine() {
  return `<div class="topline${state.headerVisible ? '' : ' topline--hidden'}"><span class="wordmark">homenavi<span class="wordmark-dot">.</span></span></div>`;
}
function home() {
  const on = devices.filter(device => device.on && !device.unavailable).length;
  const unavailable = devices.filter(device => device.unavailable).length;
  return `${topLine()}<div class="dashboard-heading"><h1 class="page-title">Welcome back, Alex <span class="wave">✳</span></h1></div>
    <div class="dashboard-toolbar"><span><span class="online-dot"></span> <strong>${on} on</strong>${unavailable ? ` · ${unavailable} unavailable` : ''}${state.scenario === 'offline' ? ' · last known' : ''}</span><button class="dashboard-edit" data-action="edit-dashboard" aria-pressed="${state.editing}">${state.editing ? 'Done' : '✎ &nbsp; Edit dashboard'}</button></div>
    ${state.editing ? `<div class="edit-notice">Drag a handle or use the arrows to arrange widgets. Controls are paused while editing.</div><div class="edit-tools"><button data-action="add-widget-toggle" aria-expanded="${state.addWidget}">+ Add widget</button><button data-action="reset-dashboard">Reset layout</button></div>${state.addWidget ? `<div class="add-widget-panel">${defaultWidgets.map(id => `<button data-action="add-widget" data-id="${id}" ${state.widgets.includes(id) ? 'disabled' : ''}>${widgetNames[id]} ${state.widgets.includes(id) ? '· Added' : '· Add'}</button>`).join('')}</div>` : ''}` : ''}
    <div class="dashboard-widgets">${state.widgets.length ? state.widgets.map(dashboardWidget).join('') : '<p class="empty">No widgets yet. Add one to your dashboard.</p>'}</div>
    <p class="note dashboard-note">Sample dashboard · Layout and controls are for preview only.</p>`;
}
function widgetHeader(title, subtitle, iconName) {
  return `<div class="widget-header"><div class="widget-title">${icon(iconName)}<span>${title}</span></div>${subtitle ? `<span class="widget-subtitle">${subtitle}</span>` : ''}</div>`;
}
function dashboardWidget(id, index) {
  const controls = state.editing ? `<div class="widget-edit-controls" aria-label="Edit ${widgetNames[id]} widget"><span class="drag-handle" data-drag-widget="${id}" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="8" cy="5" r="2"/><circle cx="16" cy="5" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="19" r="2"/><circle cx="16" cy="19" r="2"/></svg></span><button data-action="move-widget-up" data-id="${id}" aria-label="Move ${widgetNames[id]} up" ${index === 0 ? 'disabled' : ''}>↑</button><button data-action="move-widget-down" data-id="${id}" aria-label="Move ${widgetNames[id]} down" ${index === state.widgets.length - 1 ? 'disabled' : ''}>↓</button><button data-action="remove-widget" data-id="${id}" aria-label="Remove ${widgetNames[id]}">×</button></div>` : '';
  let body = '';
  if (id === 'weather') body = `${widgetHeader('Weather', state.scenario === 'offline' ? 'Last known · sample' : 'Budapest', 'sun')}<div class="weather-main"><div class="weather-sun">${icon('sun')}</div><div><div class="weather-temp">22°<span>C</span></div><div class="weather-description">Partly cloudy</div></div><div class="weather-highlow">H: 24°<br>L: 16°</div></div><div class="forecast"><div><span>${state.scenario === 'offline' ? 'Saved' : 'Now'}</span>${icon('sun')}<strong>22°</strong></div><div><span>15:00</span>${icon('sun')}<strong>23°</strong></div><div><span>18:00</span>${icon('sun')}<strong>21°</strong></div><div><span>21:00</span>${icon('sun')}<strong>18°</strong></div></div>`;
  if (id === 'controls') body = `${widgetHeader('Quick controls', '4 devices', 'bulb')}<div class="quick-controls">${devices.slice(0, 4).map(d => `<div class="quick-control">${bubble(d.icon,d.tone)}<div class="quick-copy"><strong>${d.name}</strong><small>${deviceStatus(d)} · ${d.room}</small></div>${switchButton('toggle-device',d.id,d.on,`${d.name} power`,deviceDisabled(d))}</div>`).join('')}</div>`;
  if (id === 'graph') body = `${widgetHeader('Living room temperature', 'Last 24 hours', 'thermometer')}<div class="graph-value">21.5<span>°C</span><small>Current temperature</small></div><svg class="graph" viewBox="0 0 300 80" preserveAspectRatio="none" role="img" aria-label="Sample temperature graph, approximately 19 to 22 degrees over 24 hours"><path class="graph-grid" d="M0 16H300 M0 40H300 M0 64H300"/><path class="graph-fill" d="M0 57 C25 57 29 48 52 51 S83 62 105 48 S136 38 155 43 S183 29 203 32 S232 24 251 27 S279 16 300 19 V80 H0Z"/><path class="graph-line" d="M0 57 C25 57 29 48 52 51 S83 62 105 48 S136 38 155 43 S183 29 203 32 S232 24 251 27 S279 16 300 19"/></svg><div class="graph-axis"><span>00:00</span><span>06:00</span><span>12:00</span><span>Now</span></div>`;
  if (id === 'group') body = `${widgetHeader('Living room lights', 'Group controls', 'grid')}<div class="widget-group"><div><strong>All lights</strong><small>${groupSummary(groups[0])}</small></div>${groupButton(groups[0], state.scenario === 'offline' || groupMembers(groups[0]).some(d => d.pending || d.unavailable))}</div>`;
  if (id === 'map') body = `${widgetHeader('Home map', '', 'map')}<div class="mini-map" aria-label="Illustrative home map">${rooms.map((room, index) => `<div class="map-room ${index === 0 ? 'map-living' : ''}">${room.name}${room.temperature ? ` <span>${room.temperature}</span>` : ''}</div>`).join('')}</div><button class="widget-link" data-action="open-map">Open home map ${icon('arrow')}</button>`;
  if (id === 'automation') body = `${widgetHeader('Automation', 'Manual trigger', 'bolt')}<div class="widget-group"><div><strong>Good morning</strong><small>${automations[0].last}</small></div><button class="run-button" data-action="run" data-id="morning" ${state.scenario === 'offline' || !automations[0].enabled || !automations[0].manual ? 'disabled' : ''}>${icon('play')} Run</button></div>`;
  return `<section class="dashboard-widget glass ${id === 'weather' ? 'dashboard-weather' : ''}" data-widget="${id}">${controls}<div class="widget-body" ${state.editing ? 'inert' : ''}>${body}</div></section>`;
}
function filterSelect(tab, key, label, options) {
  const selected = state.filters[tab][key];
  return `<label class="filter-field">${label}<select data-filter="${key}" aria-label="${label}">${['All', ...options].map(option => `<option value="${option}" ${selected === option ? 'selected' : ''}>${option === 'All' ? 'Any' : option}</option>`).join('')}</select></label>`;
}
function filterToolbar(tab) {
  const f = state.filters[tab];
  const quickKey = tab === 'automations' ? 'status' : 'room';
  const quickOptions = tab === 'automations' ? ['All', 'Enabled', 'Disabled'] : ['All', 'Living room', 'Kitchen'];
  const active = Object.entries(f).filter(([key, value]) => key !== 'search' && key !== 'open' && value !== 'All').length;
  const details = tab === 'automations'
    ? filterSelect(tab, 'trigger', 'Trigger', ['Schedule', 'Manual']) + filterSelect(tab, 'tag', 'Tag', ['Daily', 'Security'])
    : filterSelect(tab, 'protocol', tab === 'groups' ? 'Member protocol' : 'Protocol', ['Zigbee', 'Wi-Fi']) + filterSelect(tab, 'tag', tab === 'groups' ? 'Member tag' : 'Tag', ['Lighting', 'Kitchen', 'Media']) + (tab === 'devices' ? filterSelect(tab, 'power', 'Power', ['On', 'Off']) : '');
  return `<label class="searchbox">${icon('search')}<input class="filter-search" type="search" placeholder="Search ${tab}" aria-label="Search ${tab}" value="${escapeHtml(f.search)}"></label>
    <div class="filter-toolbar"><div class="chips" aria-label="${tab === 'automations' ? 'Filter by status' : 'Filter by room'}">${quickOptions.map(option => `<button class="chip ${f[quickKey] === option ? 'active' : ''}" aria-pressed="${f[quickKey] === option}" data-action="quick-filter" data-id="${option}">${option}</button>`).join('')}</div><button class="filter-button ${active ? 'has-filters' : ''}" data-action="toggle-filters" aria-expanded="${f.open}" ${f.open ? 'aria-controls="more-filters"' : ''}>${icon('sliders')}<span>Filters${active ? ` · ${active}` : ''}</span></button></div>
    ${f.open ? `<div id="more-filters" class="filter-panel"><div class="filter-panel-header"><strong>More filters</strong><button class="text-button" data-action="clear-filters">Clear all</button></div><div class="filter-fields">${details}</div></div>` : ''}`;
}
function matchesSearch(text, query) {
  return text.toLowerCase().includes(query.trim().toLowerCase());
}
function collectionTabs() {
  return `<div class="collection-tabs" role="group" aria-label="Device collections"><button data-action="collection" data-id="devices" aria-pressed="${state.collection === 'devices'}">Devices</button><button data-action="collection" data-id="groups" aria-pressed="${state.collection === 'groups'}">Groups</button></div>`;
}
function devicesPage() {
  const f = state.filters.devices;
  const filtered = devices.filter(d => (f.room === 'All' || d.room === f.room) && (f.protocol === 'All' || d.protocol === f.protocol) && (f.tag === 'All' || d.tags.includes(f.tag)) && (f.power === 'All' || (!d.unavailable && (d.on ? 'On' : 'Off') === f.power)) && matchesSearch([d.name, d.room, d.protocol, ...d.tags].join(' '), f.search));
  return `${topLine()}<header class="page-head"><h1 class="page-title">Devices</h1></header>${collectionTabs()}
    ${filterToolbar('devices')}
    <div class="list-heading">${filtered.length} ${filtered.length === 1 ? 'DEVICE' : 'DEVICES'}</div>
    ${filtered.length ? `<div class="card-grid">${filtered.map(deviceCard).join('')}</div>` : '<p class="empty">No devices match your filters.</p>'}
    <p class="note">Device names, rooms, and controls are examples for this concept.</p>`;
}
function groupMembers(group) {
  return group.members.map(id => devices.find(device => device.id === id));
}
function groupsPage() {
  const f = state.filters.groups;
  const filtered = groups.filter(group => {
    const members = groupMembers(group);
    return (f.room === 'All' || members.some(d => d.room === f.room)) && (f.protocol === 'All' || members.some(d => d.protocol === f.protocol)) && (f.tag === 'All' || members.some(d => d.tags.includes(f.tag))) && matchesSearch([group.name, ...members.map(d => d.name)].join(' '), f.search);
  });
  return `${topLine()}<header class="page-head"><h1 class="page-title">Devices</h1></header>${collectionTabs()}
    ${filterToolbar('groups')}
    <div class="list-heading">${filtered.length} ${filtered.length === 1 ? 'GROUP' : 'GROUPS'}</div>
    ${filtered.length ? filtered.map(group => { const members = groupMembers(group); return `<article class="group-card">${groupButton(group, state.scenario === 'offline' || members.some(d => d.pending || d.unavailable))}<button class="group-open" data-action="group-detail" data-id="${group.id}"><span class="group-header">${bubble(group.icon, group.tone)}<span><strong>${group.name}</strong><small>${groupSummary(group)} · ${[...new Set(members.map(d => d.room))].join(', ')}</small></span></span><span class="group-devices">${members.map(d => `<span class="device-pill">${d.name}</span>`).join('')}</span></button></article>`; }).join('') : '<p class="empty">No groups match your filters.</p>'}
    <p class="note">Group controls are simulated and update the sample devices.</p>`;
}
function automationCard(a) {
  return `<article class="glass automation-card"><div class="automation-head">${bubble('bolt','warm')}<button class="item-detail" data-action="automation-detail" data-id="${a.id}"><strong>${a.name}</strong><small>${a.description}</small></button>${switchButton('toggle-automation', a.id, a.enabled, `${a.name} enabled`, state.scenario === 'offline')}</div><div class="automation-foot"><span>${a.manual ? a.last : 'No manual trigger'}</span><button class="run-button" data-action="run" data-id="${a.id}" ${state.scenario === 'offline' || !a.enabled || !a.manual ? 'disabled' : ''}>${icon('play')} Run now</button></div></article>`;
}
function automationsPage() {
  const f = state.filters.automations;
  const filtered = automations.filter(a => (f.status === 'All' || (a.enabled ? 'Enabled' : 'Disabled') === f.status) && (f.trigger === 'All' || a.trigger === f.trigger) && (f.tag === 'All' || a.tags.includes(f.tag)) && matchesSearch(`${a.name} ${a.description}`, f.search));
  return `${topLine()}<header class="page-head"><h1 class="page-title">Automations</h1></header>
    ${filterToolbar('automations')}
    <div class="list-heading">${filtered.length} ${filtered.length === 1 ? 'AUTOMATION' : 'AUTOMATIONS'}</div>${filtered.length ? filtered.map(automationCard).join('') : '<p class="empty">No automations match your filters.</p>'}<p class="note">Runs and schedules shown here are illustrative, not connected to HomeNavi.</p>`;
}
function mapPage() {
  const roomDevices = devices.filter(device => device.room === state.selectedRoom);
  return `${topLine()}<header class="page-head"><h1 class="page-title">Home map</h1></header><p class="map-intro">Explore your rooms and devices.</p>
    <div class="floorplan" aria-label="Illustrative home map">${rooms.map((room, index) => { const roomDevices = devices.filter(device => device.room === room.name); const lightsOn = roomDevices.filter(device => device.tags.includes('Lighting') && device.on && !device.unavailable).length; return `<button class="floor-room floor-room--${index}" data-action="select-room" data-id="${room.name}" aria-pressed="${state.selectedRoom === room.name}"><strong>${room.name}</strong>${room.temperature ? `<span class="floor-temperature">${room.temperature}</span>` : ''}<span>${roomDevices.length} devices${lightsOn ? ` · ${lightsOn} ${lightsOn === 1 ? 'light' : 'lights'} on` : ''}</span></button>`; }).join('')}</div>
    <div class="map-room-heading"><h2>${state.selectedRoom}</h2><span>${roomDevices.length} devices</span></div>
    ${roomDevices.length ? `<div class="card-grid">${roomDevices.map(deviceCard).join('')}</div>` : '<p class="empty">No sample devices in this room.</p>'}
    <p class="note">Illustrative floor plan and sample data.</p>`;
}
const moreItems = [
  { id: 'map', name: 'Home map', detail: 'See your space', icon: 'map' },
  { id: 'apps', name: 'Integrations', detail: 'Your connected apps', icon: 'grid' },
  { id: 'users', name: 'People', detail: 'People in your home', icon: 'person' },
  { id: 'profile', name: 'Profile & settings', detail: 'Account and preferences', icon: 'person' },
  { id: 'about', name: 'About HomeNavi', detail: 'App information', icon: 'home' },
];
function morePage() {
  if (state.morePage) {
    const item = moreItems.find(i => i.id === state.morePage);
    return `${topLine()}<button class="text-button" data-action="more-back">${icon('back')} More</button><header class="page-head"><h1 class="page-title">${item.name}</h1></header><div class="glass climate">${bubble(item.icon)}<div class="climate-copy"><strong>Concept placeholder</strong><span>This destination will reuse the existing HomeNavi experience.</span></div></div><p class="note">The detailed layout for this destination is not part of this wireframe.</p>`;
  }
  return `${topLine()}<header class="page-head"><h1 class="page-title">More</h1></header>
    <div class="glass more-card">${moreItems.map(item => `<button class="list-row" data-action="${item.id === 'map' ? 'open-map' : 'more-page'}" data-id="${item.id}">${bubble(item.icon)}<span><strong>${item.name}</strong><small>${item.detail}</small></span>${icon('chevron')}</button>`).join('')}</div>
    <p class="note">Administrative destinations and installed integrations would appear here according to your permissions.</p>
    <section class="preview-states"><label for="preview-scenario">Preview app states</label><p>Mock demonstration only. Choose a state, then open a tab.</p><select id="preview-scenario"><option value="normal" ${state.scenario === 'normal' ? 'selected' : ''}>Normal</option><option value="loading" ${state.scenario === 'loading' ? 'selected' : ''}>Loading</option><option value="offline" ${state.scenario === 'offline' ? 'selected' : ''}>Offline</option><option value="permission" ${state.scenario === 'permission' ? 'selected' : ''}>Permission denied</option><option value="failure" ${state.scenario === 'failure' ? 'selected' : ''}>Command failure</option></select><button class="state-action" data-action="setup-server">Preview connection &amp; sign in ${icon('arrow')}</button></section>`;
}
function escapeHtml(value) {
  return value.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function loadingState() {
  const title = tabs.find(tab => tab.id === state.tab).label;
  const card = `<div class="skeleton-card"><div class="skeleton-row"><span class="skeleton-block skeleton-icon"></span><span class="skeleton-lines"><span class="skeleton-block"></span><span class="skeleton-block short"></span></span><span class="skeleton-block skeleton-switch"></span></div><div class="skeleton-divider"></div><div class="skeleton-row"><span class="skeleton-block skeleton-value"></span><span class="skeleton-block skeleton-value"></span></div></div>`;
  const homeLoading = state.tab === 'home';
  return `${topLine()}<div role="status" class="visually-hidden">Loading ${homeLoading ? 'your home' : title}…</div>
    ${homeLoading ? '<div class="skeleton-heading" aria-hidden="true"><span class="skeleton-block"></span><span class="skeleton-block short"></span></div>' : `<header class="page-head"><h1 class="page-title">${title}</h1></header>`}
    <div class="skeleton-layout" aria-hidden="true">
      ${homeLoading ? `<div class="skeleton-card skeleton-weather"><span class="skeleton-block short"></span><span class="skeleton-block skeleton-temperature"></span><div class="skeleton-row"><span class="skeleton-block skeleton-value"></span><span class="skeleton-block skeleton-value"></span><span class="skeleton-block skeleton-value"></span></div></div>${card}${card}`
        : state.tab === 'map' ? `<div class="skeleton-map"><span class="skeleton-block"></span><span class="skeleton-block"></span><span class="skeleton-block"></span></div>${card}${card}`
        : `<div class="skeleton-block skeleton-search"></div><div class="skeleton-row skeleton-filters"><span class="skeleton-block"></span><span class="skeleton-block"></span><span class="skeleton-block"></span></div>${card}${card}${card}`}
    </div>`;
}
function authScreen() {
  const brand = `<div class="auth-brand"><span class="wordmark">homenavi<span class="wordmark-dot">.</span></span><span class="auth-preview">Interactive preview</span></div>`;
  if (state.authPage === 'permission') return `${brand}<section class="auth-screen">
    <div class="auth-symbol">${icon('lock')}</div><h1>Access unavailable</h1>
    <p>Your account doesn’t have access to this home. Ask your home administrator for permission, or sign in with another account.</p>
    <button class="auth-primary" data-action="sign-in">Sign in with another account ${icon('arrow')}</button>
    <button class="auth-secondary" data-action="setup-server">Change server</button>
    <button class="auth-preview-link" data-action="preview-settings">Back to preview settings</button></section>`;
  if (state.authPage === 'recovery') return `${brand}<section class="auth-screen">
    <button class="auth-back" data-action="sign-in">${icon('back')} Sign in</button>
    <h1>Forgot password?</h1><p>Contact your home administrator or use the recovery method provided by your HomeNavi server.</p>
    <p class="auth-disclaimer">Preview only. No reset request is sent.</p>
    <button class="auth-secondary" data-action="sign-in">Back to sign in</button>
    <button class="auth-preview-link" data-action="preview-settings">Back to preview settings</button></section>`;
  if (state.authPage === 'login') return `${brand}<section class="auth-screen">
    <button class="auth-back" data-action="setup-server">${icon('back')} Server</button>
    <h1>Welcome back</h1><p>Sign in to your HomeNavi account.</p>
    <div class="auth-server"><span>Connecting to</span><strong>${escapeHtml(state.server)}</strong></div>
    <form id="login-form" class="auth-form">
      <label for="login-user">Username</label><input id="login-user" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required>
      <label for="login-password">Password</label><div class="password-field"><input id="login-password" name="password" type="password" autocomplete="current-password" required><button type="button" data-action="show-password" aria-controls="login-password" aria-pressed="false">Show</button></div>
      <button type="button" class="auth-inline-link" data-action="forgot-password">Forgot password?</button>
      <button class="auth-primary" type="submit">Sign in ${icon('arrow')}</button>
    </form><button class="auth-secondary" data-action="passkey-preview">Use passkey or biometrics</button><p class="auth-disclaimer">Preview only. Credentials are not sent or saved. Passkey support depends on your server and device.</p>
    <button class="auth-preview-link" data-action="preview-settings">Back to preview settings</button></section>`;
  return `${brand}<section class="auth-screen">
    <div class="auth-symbol">${icon('home')}</div><h1>Connect to your home</h1>
    <p>Enter your HomeNavi server address, or look for a server on your home Wi-Fi.</p>
    <button class="auth-discover" data-action="discover-server"><span class="auth-discover-icon">${icon('search')}</span><span><strong>Find on local network</strong><small>Explore a sample discovery result</small></span>${icon('chevron')}</button>
    ${state.discovery ? `<div class="auth-result"><div><strong>HomeNavi · Example home</strong><small>Sample result · not a real scan</small></div><button data-action="use-discovered">Use</button></div>` : ''}
    <div class="auth-divider"><span>or enter manually</span></div>
    <form id="server-form" class="auth-form" novalidate>
      <label for="server-address">Server address</label><input id="server-address" name="server" type="url" inputmode="url" autocapitalize="none" spellcheck="false" placeholder="https://home.example.com" value="${escapeHtml(state.server)}" required ${state.connectionError ? 'aria-invalid="true"' : ''} aria-describedby="server-help${state.connectionError ? ' server-error' : ''}">
      <small id="server-help">Include http:// or https:// and a port if needed.</small>
      ${state.connectionError ? `<small id="server-error" class="auth-error" role="alert">${state.connectionError}</small>` : ''}
      <button class="auth-primary" type="submit">Continue ${icon('arrow')}</button>
    </form><p class="auth-disclaimer">Preview only. No network scan or server connection is made.</p>
    <button class="auth-preview-link" data-action="preview-settings">Back to preview settings</button></section>`;
}
function render() {
  const pages = { home, devices: state.collection === 'groups' ? groupsPage : devicesPage, map: mapPage, automations: automationsPage, more: morePage };
  const chipScroll = content.dataset.tab === state.tab ? content.querySelector('.chips')?.scrollLeft : 0;
  const blocked = state.tab !== 'more' && state.scenario === 'loading';
  const banner = state.scenario === 'offline' && state.tab !== 'more' ? `<section class="state-banner"><div class="state-banner-icon" aria-hidden="true">${icon('offline')}</div><div class="state-banner-copy" role="status"><strong>Offline</strong><span>Showing last known sample data. Controls are unavailable. Updated 5 min ago.</span></div><button class="state-link" data-action="preview-settings">Preview settings</button></section>` : '';
  content.innerHTML = state.authPage ? authScreen() : blocked ? loadingState() : pages[state.tab]();
  content.classList.toggle('content--auth', Boolean(state.authPage));
  tabbar.hidden = Boolean(state.authPage);
  if (banner && !state.authPage) content.querySelector('.topline')?.insertAdjacentHTML('afterend', banner);
  content.dataset.tab = state.tab;
  const chips = content.querySelector('.chips');
  const selectedChip = chips?.querySelector('.chip.active');
  if (chips && selectedChip) {
    chips.scrollLeft = chipScroll || 0;
    const bounds = chips.getBoundingClientRect();
    const selected = selectedChip.getBoundingClientRect();
    if (selected.right > bounds.right) chips.scrollLeft += selected.right - bounds.right;
    else if (selected.left < bounds.left) chips.scrollLeft -= bounds.left - selected.left;
  }
  tabbar.innerHTML = tabs.map(tab => `<button class="tab ${state.tab === tab.id ? 'active' : ''}" data-action="tab" data-id="${tab.id}" ${state.tab === tab.id ? 'aria-current="page"' : ''}>${icon(tab.icon)}<span>${tab.label}</span></button>`).join('');
  if (state.sheet) renderSheet();
}
function renderSheet() {
  if (state.sheetKind === 'group') {
    const group = groups.find(item => item.id === state.sheet);
    if (!group) return;
    const members = groupMembers(group);
    sheet.innerHTML = `<div class="sheet-handle"></div><div class="sheet-head"><div><h2 id="sheet-title">${group.name}</h2><p>${groupSummary(group)} · Sample group</p></div><button class="close-button" data-action="close-sheet" aria-label="Close group controls">${icon('close')}</button></div>
      <div class="glass sheet-control"><div><strong>All devices</strong><small>${groupSummary(group)}</small></div>${groupButton(group, state.scenario === 'offline' || members.some(device => device.pending || device.unavailable))}</div>
      <h3 class="sheet-section-title">Devices</h3>${members.map(device => `<div class="sheet-member"><div><strong>${device.name}</strong><small>${deviceStatus(device)}</small></div>${switchButton('toggle-device', device.id, device.on, `${device.name} power`, deviceDisabled(device))}</div>`).join('')}
      <p class="sheet-note">Group and device controls use sample data only.</p>`;
    return;
  }
  if (state.sheetKind === 'automation') {
    const automation = automations.find(item => item.id === state.sheet);
    if (!automation) return;
    sheet.innerHTML = `<div class="sheet-handle"></div><div class="sheet-head"><div><h2 id="sheet-title">${automation.name}</h2><p>${automation.description} · Sample automation</p></div><button class="close-button" data-action="close-sheet" aria-label="Close automation details">${icon('close')}</button></div>
      <div class="glass sheet-control"><div><strong>Enabled</strong><small>${automation.enabled ? 'On' : 'Off'}</small></div>${switchButton('toggle-automation', automation.id, automation.enabled, `${automation.name} enabled`, state.scenario === 'offline')}</div>
      <h3 class="sheet-section-title">Actions</h3><ol class="automation-steps">${automation.steps.map(step => `<li>${step}</li>`).join('')}</ol>
      <p class="sheet-note">${automation.last} · Sample data${automation.manual ? '' : ' · No manual trigger'}</p><button class="run-button sheet-run" data-action="run" data-id="${automation.id}" ${state.scenario === 'offline' || !automation.enabled || !automation.manual ? 'disabled' : ''}>${icon('play')} Run now</button>`;
    return;
  }
  const d = devices.find(device => device.id === state.sheet);
  if (!d) return;
  sheet.innerHTML = `<div class="sheet-handle"></div><div class="sheet-head"><div><p class="kicker">${d.room}</p><h2 id="sheet-title">${d.name}</h2><p>${d.detail} · Sample device</p></div><button class="close-button" data-action="close-sheet" aria-label="Close device controls">${icon('close')}</button></div>
    <div class="glass sheet-control"><div><strong>Power</strong><small role="status">${deviceStatus(d)}</small></div>${switchButton('toggle-device', d.id, d.on, `${d.name} power`, deviceDisabled(d))}</div>
    ${d.error && state.scenario !== 'offline' ? commandError(d) : ''}
    ${d.brightness !== undefined ? `<div class="range-wrap"><div class="range-label"><label for="brightness">Brightness</label><span id="brightness-value">${d.brightness}%</span></div><input id="brightness" type="range" min="0" max="100" value="${d.brightness}" ${deviceDisabled(d) || !d.on || state.scenario === 'failure' ? 'disabled' : ''}></div>` : ''}
    ${d.colorTemp !== undefined ? `<div class="range-wrap"><div class="range-label"><label for="color-temp">Color temperature</label><span id="color-temp-value">${d.colorTemp} K</span></div><input id="color-temp" type="range" min="2000" max="6500" step="100" value="${d.colorTemp}" ${deviceDisabled(d) || !d.on || state.scenario === 'failure' ? 'disabled' : ''}></div>` : ''}
    ${d.brightness !== undefined && !d.on ? '<p class="sheet-note">Turn on this light to adjust it.</p>' : ''}
    <div class="sheet-history"><strong>Recent activity</strong><span>Sample history · Today, 7:00 AM</span></div>
    <p class="sheet-note">This is a layout preview. Controls only change the sample data on this page.</p>`;
}
function finishDeviceCommand(device, shouldFail) {
  device.pending = false;
  device.error = shouldFail || state.scenario === 'offline';
  if (!device.error) device.on = !device.on;
  notify(device.error ? `${device.name} · command failed` : `${device.name} · ${device.on ? 'on' : 'off'}`, device.error ? 'error' : 'success');
  const active = document.activeElement;
  const searchFocused = active?.classList.contains('filter-search');
  const cursor = searchFocused ? active.selectionStart : null;
  const activeId = active?.id;
  const activeAction = active?.dataset.action;
  const activeDataId = active?.dataset.id;
  const wasInSheet = sheet.contains(active);
  render();
  if (searchFocused) {
    const search = content.querySelector('.filter-search');
    search?.focus({ preventScroll: true });
    if (search && cursor !== null) search.setSelectionRange(cursor, cursor);
  } else {
    const container = wasInSheet ? sheet : document;
    const replacement = activeId ? container.querySelector(`#${activeId}`) : [...container.querySelectorAll('[data-action]')].find(element => element.dataset.action === activeAction && element.dataset.id === activeDataId);
    if (replacement && !replacement.disabled) replacement.focus({ preventScroll: true });
  }
}
function notify(message, kind = 'info') {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.dataset.kind = kind;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
}
function closeSheet() {
  state.sheet = null;
  overlay.hidden = true;
  content.inert = false;
  tabbar.inert = false;
  render();
  const returnFocus = [...content.querySelectorAll('[data-action]')].find(element => element.dataset.action === returnFocusAction && element.dataset.id === returnFocusId) || content.querySelector('.filter-search');
  returnFocus?.focus();
}
function scrollToTop() {
  content.scrollTop = 0;
  screen.style.setProperty('--scroll-offset', '0px');
  lastScrollTop = 0;
  state.headerVisible = true;
}
content.addEventListener('scroll', () => {
  const current = Math.max(0, content.scrollTop);
  screen.style.setProperty('--scroll-offset', `${current}px`);
  if (current <= 8) state.headerVisible = true;
  else if (current > lastScrollTop + 3) state.headerVisible = false;
  else if (current < lastScrollTop - 3) state.headerVisible = true;
  lastScrollTop = current;
  const topline = content.querySelector('.topline');
  topline?.classList.toggle('topline--hidden', !state.headerVisible);
}, { passive: true });
document.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) {
    if (event.target === overlay) closeSheet();
    return;
  }
  const { action, id } = button.dataset;
  if (state.editing && button.closest('.widget-body')) return;
  if (action === 'show-password') {
    const input = content.querySelector('#login-password');
    const showing = input.type === 'password';
    input.type = showing ? 'text' : 'password';
    button.textContent = showing ? 'Hide' : 'Show';
    button.setAttribute('aria-pressed', String(showing));
    return;
  }
  if (action === 'passkey-preview') { notify('Passkeys and biometrics are not available in this preview.'); return; }
  const previousMorePage = state.morePage;
  const filterTab = state.tab === 'devices' ? state.collection : state.tab;
  if (action === 'tab') { Object.values(state.filters).forEach(filter => { filter.open = false; }); state.tab = id; if (id === 'devices') state.collection = 'devices'; state.morePage = null; if (id !== 'more' && state.scenario === 'permission') state.authPage = 'permission'; scrollToTop(); }
  if (action === 'collection') { Object.values(state.filters).forEach(filter => { filter.open = false; }); state.collection = id; scrollToTop(); }
  if (action === 'quick-filter') state.filters[filterTab][filterTab === 'automations' ? 'status' : 'room'] = id;
  if (action === 'toggle-filters') state.filters[filterTab].open = !state.filters[filterTab].open;
  if (action === 'clear-filters') state.filters[filterTab] = { ...defaultFilters(filterTab), open: true };
  if (action === 'more-page') { state.morePage = id; scrollToTop(); }
  if (action === 'more-back') { state.morePage = null; scrollToTop(); }
  if (action === 'preview-settings') { state.tab = 'more'; state.morePage = null; state.authPage = null; scrollToTop(); }
  if (action === 'setup-server') { state.authPage = 'setup'; state.connectionError = ''; scrollToTop(); }
  if (action === 'sign-in') { state.authPage = state.server ? 'login' : 'setup'; scrollToTop(); }
  if (action === 'forgot-password') { state.authPage = 'recovery'; scrollToTop(); }
  if (action === 'discover-server') { state.server = content.querySelector('#server-address').value; state.discovery = true; }
  if (action === 'use-discovered') { state.server = 'https://home.example.com'; state.discovery = false; state.connectionError = ''; }
  if (action === 'open-map') { state.tab = 'map'; state.morePage = null; scrollToTop(); }
  if (action === 'select-room') state.selectedRoom = id;
  if (action === 'edit-dashboard') { state.editing = !state.editing; state.addWidget = false; }
  if (action === 'add-widget-toggle') state.addWidget = !state.addWidget;
  if (action === 'reset-dashboard') { state.widgets = [...defaultWidgets]; state.addWidget = false; }
  if (action === 'remove-widget') state.widgets = state.widgets.filter(widget => widget !== id);
  if (action === 'add-widget' && !state.widgets.includes(id) && defaultWidgets.includes(id)) { state.widgets.push(id); state.addWidget = false; }
  if (action === 'move-widget-up' || action === 'move-widget-down') {
    const index = state.widgets.indexOf(id);
    const target = index + (action === 'move-widget-up' ? -1 : 1);
    if (index >= 0 && target >= 0 && target < state.widgets.length) [state.widgets[index], state.widgets[target]] = [state.widgets[target], state.widgets[index]];
  }
  if (['device-detail', 'group-detail', 'automation-detail'].includes(action)) {
    state.sheet = id; state.sheetKind = action.replace('-detail', ''); returnFocusId = id; returnFocusAction = action;
    overlay.hidden = false; content.inert = true; tabbar.inert = true;
  }
  if (action === 'close-sheet') { closeSheet(); return; }
  if (action === 'toggle-device') {
    const device = devices.find(d => d.id === id);
    if (!device || deviceDisabled(device)) return;
    device.error = false;
    device.pending = true;
    notify(`${device.name} · updating`);
    const shouldFail = state.scenario === 'failure';
    const revision = state.scenarioRevision;
    setTimeout(() => { if (revision === state.scenarioRevision) finishDeviceCommand(device, shouldFail); }, 900);
  }
  if (action === 'toggle-group') {
    const members = groupMembers(groups.find(group => group.id === id));
    if (state.scenario === 'offline' || members.some(device => device.pending || device.unavailable)) return;
    if (state.scenario === 'failure') { notify('Group command failed · try again', 'error'); return; }
    const next = !members.every(device => device.on);
    members.forEach(device => { device.on = next; device.error = false; });
  }
  if (action === 'toggle-automation') {
    if (state.scenario === 'offline') return;
    if (state.scenario === 'failure') { notify('Automation update failed · try again', 'error'); return; }
    const automation = automations.find(a => a.id === id); automation.enabled = !automation.enabled;
  }
  if (action === 'run') {
    const automation = automations.find(a => a.id === id);
    if (!automation || !automation.enabled || !automation.manual || state.scenario === 'offline') return;
    if (state.scenario === 'failure') { notify('Automation run failed · try again', 'error'); return; }
    automation.last = 'Last ran just now';
    render();
    if (state.sheet) sheet.querySelector('[data-action="run"]')?.focus({ preventScroll: true });
    else content.querySelector(`[data-action="run"][data-id="${id}"]`)?.focus({ preventScroll: true });
    notify(`${automation.name} · simulated run`, 'success');
    return;
  }
  render();
  if (action === 'preview-settings') {
    content.querySelector('#preview-scenario')?.focus();
    return;
  }
  if (action === 'tab' && state.authPage) {
    const heading = content.querySelector('h1');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    return;
  }
  if (['setup-server', 'sign-in', 'forgot-password', 'discover-server', 'use-discovered'].includes(action)) {
    const target = action === 'discover-server' ? '[data-action="use-discovered"]' : action === 'use-discovered' ? '#server-address' : 'h1';
    const element = content.querySelector(target);
    if (element?.tagName === 'H1') element.tabIndex = -1;
    element?.focus({ preventScroll: true });
    return;
  }
  if (['device-detail', 'group-detail', 'automation-detail'].includes(action) || (state.sheet && ['toggle-device', 'toggle-group', 'toggle-automation'].includes(action))) {
    sheet.querySelector('.close-button').focus();
  } else {
    const container = action === 'tab' ? tabbar : content;
    const replacement = [...container.querySelectorAll('button[data-action]')].find(candidate => candidate.dataset.action === action && candidate.dataset.id === id);
    const fallback = action === 'more-page' ? content.querySelector('[data-action="more-back"]')
      : action === 'open-map' ? tabbar.querySelector('[data-id="map"]')
      : action === 'more-back' ? [...content.querySelectorAll('[data-action="more-page"]')].find(candidate => candidate.dataset.id === previousMorePage)
      : action === 'remove-widget' || action.startsWith('move-widget-') ? content.querySelector('[data-action="edit-dashboard"]')
      : action === 'toggle-device' ? [...content.querySelectorAll('[data-action="device-detail"]')].find(candidate => candidate.dataset.id === id) || content.querySelector('[data-action="edit-dashboard"]')
      : content.querySelector('.filter-search');
    (replacement && !replacement.disabled ? replacement : fallback)?.focus({ preventScroll: true });
  }
});
document.addEventListener('submit', event => {
  if (!['server-form', 'login-form'].includes(event.target.id)) return;
  event.preventDefault();
  if (event.target.id === 'server-form') {
    const address = event.target.elements.server.value.trim();
    state.server = address;
    let url;
    try { url = new URL(address); } catch { state.connectionError = 'Enter a valid server address.'; }
    if (url && (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)) state.connectionError = 'Use an HTTP(S) address without credentials, a query, or a fragment.';
    else if (url) { state.server = url.href; state.connectionError = ''; state.authPage = 'login'; }
    render();
    const focus = content.querySelector(state.connectionError ? '#server-address' : '#login-user');
    focus?.focus();
    return;
  }
  if (!event.target.reportValidity()) return;
  state.authPage = null;
  state.scenario = 'normal';
  state.tab = 'home';
  scrollToTop();
  render();
  content.querySelector('.page-title')?.setAttribute('tabindex', '-1');
  content.querySelector('.page-title')?.focus({ preventScroll: true });
  notify('Signed in to the sample home');
});
document.addEventListener('input', event => {
  const filterTab = state.tab === 'devices' ? state.collection : state.tab;
  if (event.target.classList.contains('filter-search')) {
    const position = event.target.selectionStart;
    state.filters[filterTab].search = event.target.value;
    render();
    const input = content.querySelector('.filter-search');
    input.focus();
    input.setSelectionRange(position, position);
  }
  if (['brightness', 'color-temp'].includes(event.target.id) && state.sheetKind === 'device') {
    const device = devices.find(d => d.id === state.sheet);
    if (!device || deviceDisabled(device) || !device.on || state.scenario === 'failure') return;
    const key = event.target.id === 'brightness' ? 'brightness' : 'colorTemp';
    device[key] = Number(event.target.value);
    document.querySelector(`#${event.target.id}-value`).textContent = `${device[key]}${key === 'brightness' ? '%' : ' K'}`;
  }
});
document.addEventListener('change', event => {
  if (event.target.id === 'preview-scenario') {
    state.scenario = event.target.value;
    state.scenarioRevision++;
    devices.forEach(device => { device.pending = false; device.error = false; });
    clearTimeout(toastTimer);
    document.querySelector('#toast').classList.remove('show');
    render();
    content.querySelector('#preview-scenario')?.focus({ preventScroll: true });
    return;
  }
  const key = event.target.dataset.filter;
  const filterTab = state.tab === 'devices' ? state.collection : state.tab;
  if (!key || !state.filters[filterTab] || !(key in state.filters[filterTab])) return;
  state.filters[filterTab][key] = event.target.value;
  render();
  content.querySelector(`select[data-filter="${key}"]`)?.focus();
});
document.addEventListener('keydown', event => {
  if (!state.sheet) return;
  if (event.key === 'Escape') { closeSheet(); return; }
  if (event.key === 'Tab') {
    const focusable = [...sheet.querySelectorAll('button:not(:disabled), input:not(:disabled)')];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
});
let dragWidget = null;
content.addEventListener('pointerdown', event => {
  const handle = event.target.closest('[data-drag-widget]');
  if (!state.editing || !handle || event.button !== 0) return;
  const widget = handle.closest('.dashboard-widget');
  const bounds = widget.getBoundingClientRect();
  const ghost = widget.cloneNode(true);
  ghost.classList.add('widget-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
  ghost.style.width = `${bounds.width}px`;
  ghost.style.left = `${bounds.left}px`;
  ghost.style.top = `${bounds.top}px`;
  document.body.appendChild(ghost);
  dragWidget = { id: handle.dataset.dragWidget, target: null, pointerId: event.pointerId, ghost, offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top };
  handle.setPointerCapture(event.pointerId);
  widget.classList.add('widget-dragging');
  event.preventDefault();
});
content.addEventListener('pointermove', event => {
  if (!dragWidget || dragWidget.pointerId !== event.pointerId) return;
  const screenBounds = screen.getBoundingClientRect();
  const ghost = dragWidget.ghost;
  const left = Math.max(screenBounds.left, Math.min(event.clientX - dragWidget.offsetX, screenBounds.right - ghost.offsetWidth));
  const top = Math.max(screenBounds.top, Math.min(event.clientY - dragWidget.offsetY, screenBounds.bottom - ghost.offsetHeight));
  ghost.style.left = `${left}px`;
  ghost.style.top = `${top}px`;
  const bounds = content.getBoundingClientRect();
  if (event.clientY < bounds.top + 55) content.scrollTop -= 12;
  else if (event.clientY > bounds.bottom - 55) content.scrollTop += 12;
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-widget]');
  content.querySelector('.widget-drop-target')?.classList.remove('widget-drop-target');
  dragWidget.target = target && target.dataset.widget !== dragWidget.id ? target.dataset.widget : null;
  if (dragWidget.target) target.classList.add('widget-drop-target');
});
function finishWidgetDrag(event) {
  if (!dragWidget || dragWidget.pointerId !== event.pointerId) return;
  const { id, target } = dragWidget;
  dragWidget.ghost.remove();
  dragWidget = null;
  content.querySelector('.widget-dragging')?.classList.remove('widget-dragging');
  content.querySelector('.widget-drop-target')?.classList.remove('widget-drop-target');
  if (event.type !== 'pointerup' || !target) return;
  const from = state.widgets.indexOf(id);
  const to = state.widgets.indexOf(target);
  if (from < 0 || to < 0) return;
  state.widgets.splice(from, 1);
  state.widgets.splice(to, 0, id);
  render();
  notify(`${widgetNames[id]} moved`, 'success');
  content.querySelector(`[data-action="move-widget-up"][data-id="${id}"]`)?.focus({ preventScroll: true });
}
content.addEventListener('pointerup', finishWidgetDrag);
content.addEventListener('pointercancel', finishWidgetDrag);
content.addEventListener('lostpointercapture', finishWidgetDrag);
render();

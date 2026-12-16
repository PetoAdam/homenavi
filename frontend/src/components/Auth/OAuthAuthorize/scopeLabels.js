export const scopeLabels = {
  'home.devices.read': 'View devices and their current status',
  'home.devices.write': 'Control devices',
  'home.inventory.read': 'View rooms and device groups',
  'home.inventory.write': 'Create device groups',
  'home.history.read': 'View device history',
  'home.automation.read': 'View automations',
  'home.automation.execute': 'Run automations',
};

export function labelForScope(scope) {
  return scopeLabels[scope] || scope;
}
// Shared HomeNavi REST paths used by the web and mobile clients.

const encodePathSegment = (value) => encodeURIComponent(String(value ?? '').trim());
// Device Hub IDs intentionally contain slashes, such as zigbee/0x..., and use a gateway catch-all route.
const hdpDevicePath = (value) => String(value ?? '').trim();

export const apiPaths = {
  mobileBootstrap: '/api/mobile/bootstrap',
  mobileValidate: '/api/mobile/validate',
  authLoginStart: '/api/auth/login/start',
  authLoginFinish: '/api/auth/login/finish',
  authRefresh: '/api/auth/refresh',
  authLogout: '/api/auth/logout',
  authMe: '/api/auth/me',
  authPasswordResetRequest: '/api/auth/password/reset/request',
  authGoogleMobileStart: '/api/auth/oauth/google/mobile/start',
  authGoogleMobileExchange: '/api/auth/oauth/google/mobile/exchange',
  hdpDevices: '/api/hdp/devices',
  hdpDeviceCommand: (deviceId) => `/api/hdp/devices/${hdpDevicePath(deviceId)}/commands`,
  ersDevices: '/api/ers/devices',
  ersDevice: (deviceId) => `/api/ers/devices/${encodePathSegment(deviceId)}`,
  ersDeviceBindings: (deviceId) => `/api/ers/devices/${encodePathSegment(deviceId)}/bindings/hdp`,
  ersGroups: '/api/ers/groups',
  ersRooms: '/api/ers/rooms',
  ersRoom: (roomId) => `/api/ers/rooms/${encodePathSegment(roomId)}`,
  ersTags: '/api/ers/tags',
  dashboardMe: '/api/dashboard/me',
  widgetCatalog: '/api/widgets/catalog',
  weather: '/api/weather',
  historyState: '/api/history/state',
  automationWorkflows: '/api/automation/workflows',
  automationWorkflow: (workflowId) => `/api/automation/workflows/${encodePathSegment(workflowId)}`,
  automationWorkflowEnable: (workflowId) => `/api/automation/workflows/${encodePathSegment(workflowId)}/enable`,
  automationWorkflowDisable: (workflowId) => `/api/automation/workflows/${encodePathSegment(workflowId)}/disable`,
  automationWorkflowRun: (workflowId) => `/api/automation/workflows/${encodePathSegment(workflowId)}/run`,
  automationWorkflowRuns: (workflowId) => `/api/automation/workflows/${encodePathSegment(workflowId)}/runs`,
  automationRun: (runId) => `/api/automation/runs/${encodePathSegment(runId)}`,
  integrationsRegistry: '/integrations/registry.json',
};

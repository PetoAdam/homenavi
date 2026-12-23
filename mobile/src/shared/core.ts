// Single bridge to the web frontend's platform-neutral logic. Mobile UI code imports shared behavior from here.
import { createHomenaviClient as createSharedClient } from '../../../frontend/src/core/api/createHomenaviClient';
import type { HomenaviClient } from '@/lib/clientTypes';

export const createHomenaviClient = createSharedClient as unknown as (options: { baseUrl: string; fetchImpl?: typeof fetch; timeoutMs?: number; onUnauthorized?: (result: unknown) => void }) => HomenaviClient;
export { apiPaths } from '../../../frontend/src/core/api/apiPaths';
export { hydrateDeviceHubRecords, publishDeviceHubDevices } from '../../../frontend/src/core/deviceHubModel';
export { SharedMqttConnection } from '../../../frontend/src/core/realtime/mqttConnection';
export { applyDeviceRealtimeMessage, DEVICE_EVENT_FILTERS } from '../../../frontend/src/core/realtime/deviceEvents';
export { buildInventoryView } from '../../../frontend/src/core/inventoryModel';
export {
  describeConnectionFailure,
  interpretBootstrap,
  interpretMobileValidation,
  isPrivateNetworkHost,
  normalizeServerUrl,
} from '../../../frontend/src/core/serverConnection';
export {
  buildDeviceCommand,
  buildPowerCommand,
  deviceControls,
  deviceMatchesFilters,
  formatDeviceSummary,
  summarizeDevices,
  toMobileControl,
  toMobileDevice,
} from '../../../frontend/src/core/deviceViewModel';
export {
  formatGroupSummary,
  toMobileAutomation,
  toMobileGroup,
  toMobileRooms,
} from '../../../frontend/src/core/collectionViewModels';
export {
  addDashboardWidget,
  formatFreshness,
  getMobileDashboardItems,
  moveMobileWidget,
  removeDashboardWidget,
  reorderMobileDashboard,
  resizeMobileWidget,
  smartLayoutMobileDashboard,
} from '../../../frontend/src/core/dashboardMobileModel';
export { COMMAND_STATUS, createCorrelationId, stateMatchesCommand } from '../../../frontend/src/core/commandLifecycle';
export { extractMetricSeries, normalizeHistoryPoints, unitForHistoryMetric } from '../../../frontend/src/core/deviceHistory';
export { collectFavoriteFieldOptionsFromDevice } from '../../../frontend/src/core/deviceMetadata';
export { presentationOptions } from '../../../frontend/src/core/devicePresentationSettings';
export { describeManagementLifecycle } from '../../../frontend/src/core/deviceManagement';
export { deviceIconOptions } from '../../../frontend/src/core/deviceIconOptions';
export { labelForScope } from '../../../frontend/src/components/Auth/OAuthAuthorize/scopeLabels';
export { useDebouncedStep, STEP_DEBOUNCE_MS } from '../../../frontend/src/core/useDebouncedStep';
export { resolveDisplayComponent, steppedValue } from '../../../frontend/src/components/common/DeviceControlRenderer/deviceControlUtils';
export { readFavoriteFieldsFromErsMeta } from '../../../frontend/src/components/Map/mapErsMeta';
export { buildPayloadForInput, isSharedControlValueValid } from '../../../frontend/src/utils/groupControls';
export { formatMetricValueAndUnitForKey as formatMetricValue } from '../../../frontend/src/utils/stateFormat';
export { listLocalWidgetCatalog } from '../../../frontend/src/core/widgetCatalog';
export { nodeTitle as webNodeTitle, nodeSubtitle as webNodeSubtitle, nodeBodyText as webNodeBodyText } from '../../../frontend/src/components/Automation/definition';
export { describeDeviceNode } from '../../../frontend/src/components/Automation/automationNodePresentation';
export { computeEdgesToRender } from '../../../frontend/src/components/Automation/automationCanvasSelectors';
export { collectSnapTargets, snapForDraw, snapPoint, snapToGrid, snapAxisToVertices } from '../../../frontend/src/components/Map/mapSnapping';
export { pointInPolygon } from '../../../frontend/src/components/Map/mapGeometry';
export { capabilitiesForDevice, compatibleCapabilities, operatorsForCapability } from '../../../frontend/src/components/Automation/capabilityModel';
export { isCapabilityValueValid } from '../../../frontend/src/components/Automation/commandArgsValidation';
export { parseDashboardDocShape } from '../../../frontend/src/components/Home/Dashboard/dashboardLayoutModel';

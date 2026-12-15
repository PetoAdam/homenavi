export type ApiResult<T = any> = {
  success: boolean;
  status: number;
  data: T;
  error?: string;
  networkError?: boolean;
  timedOut?: boolean;
};

// Mobile-facing contract implemented by the shared fetch client and the demo backend.
export interface HomenaviClient {
  baseUrl: string;
  getBootstrap(): Promise<ApiResult>;
  validateServer(): Promise<ApiResult>;
  loginStart(email: string, password: string): Promise<ApiResult>;
  loginFinish(userId: string, code: string, recoveryCode?: boolean): Promise<ApiResult>;
  requestPasswordReset(email: string): Promise<ApiResult>;
  exchangeGoogleMobileCode(payload: { code: string; code_verifier: string; redirect_uri: string }): Promise<ApiResult>;
  logout(): Promise<ApiResult>;
  getMe(): Promise<ApiResult>;
  listDevices(): Promise<ApiResult>;
  sendDeviceCommand(deviceId: string, payload: any): Promise<ApiResult>;
  listErsDevices(): Promise<ApiResult>;
  createErsDevice(payload: { name: string }): Promise<ApiResult>;
  setErsDeviceBindings(id: string, ids: string[]): Promise<ApiResult>;
  listErsGroups(): Promise<ApiResult>;
  createErsGroup(payload: { name: string; device_ids: string[] }, key?: string): Promise<ApiResult>;
  listErsRooms(): Promise<ApiResult>;
  createErsRoom(payload: { name: string; meta: object }): Promise<ApiResult>;
  patchErsRoom(id: string, patch: object): Promise<ApiResult>;
  patchErsDevice(id: string, patch: object): Promise<ApiResult>;
  listErsTags(): Promise<ApiResult>;
  getDashboard(): Promise<ApiResult>;
  updateDashboard(layoutVersion: number, doc: any): Promise<ApiResult>;
  getWidgetCatalog(): Promise<ApiResult>;
  getWeather(params: Record<string, unknown>): Promise<ApiResult>;
  listStatePoints(deviceId: string, params?: Record<string, unknown>): Promise<ApiResult>;
  listWorkflows(): Promise<ApiResult>;
  createWorkflow(payload: { name: string; definition: unknown }): Promise<ApiResult>;
  getWorkflow(id: string): Promise<ApiResult>;
  updateWorkflow(id: string, definition: unknown): Promise<ApiResult>;
  enableWorkflow(id: string): Promise<ApiResult>;
  disableWorkflow(id: string): Promise<ApiResult>;
  runWorkflow(id: string, idempotencyKey?: string): Promise<ApiResult>;
  listRuns(id: string, limit?: number): Promise<ApiResult>;
  getRun(runId: string): Promise<ApiResult>;
  getIntegrationRegistry(): Promise<ApiResult>;
}

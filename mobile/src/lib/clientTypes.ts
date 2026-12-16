export type ApiResult<T = any> = {
  success: boolean;
  status: number;
  data: T;
  error?: string;
  networkError?: boolean;
  timedOut?: boolean;
};

export type ManagedUser = {
  id: string;
  first_name: string;
  last_name: string;
  user_name: string;
  email: string;
  role: string;
  email_confirmed: boolean;
  lockout_enabled: boolean;
  profile_picture_url?: string | null;
};

export type UsersPage = { users: ManagedUser[]; page: number; page_size: number; total: number; total_pages: number };
export type UserRole = 'user' | 'resident' | 'admin';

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
  patchUser(userId: string, patch: { first_name: string; last_name: string }): Promise<ApiResult>;
  listUsers(params: { q: string; page: number; pageSize: number }): Promise<ApiResult<UsersPage>>;
  setUserRole(userId: string, role: UserRole): Promise<ApiResult>;
  setUserLockout(userId: string, lock: boolean): Promise<ApiResult>;
  generateAvatar(): Promise<ApiResult>;
  uploadProfilePicture(form: FormData): Promise<ApiResult>;
  requestEmailVerification(userId: string): Promise<ApiResult>;
  confirmEmailVerification(userId: string, code: string): Promise<ApiResult>;
  setupTwoFactor(): Promise<ApiResult<{ secret?: string; qr_code_data_url?: string }>>;
  cancelTwoFactorSetup(): Promise<ApiResult>;
  requestTwoFactorEmail(): Promise<ApiResult>;
  verifyTwoFactor(code: string, method: 'totp' | 'email'): Promise<ApiResult<{ recovery_codes?: string[] }>>;
  disableTwoFactor(code: string): Promise<ApiResult>;
  changePassword(currentPassword: string, newPassword: string, code: string): Promise<ApiResult>;
  listOAuthConsents(): Promise<ApiResult<{ consents: { client_id: string; client_name?: string; resource?: string; scopes?: string[] }[] }>>;
  revokeOAuthConsent(clientId: string): Promise<ApiResult>;
  listDevices(): Promise<ApiResult>;
  sendDeviceCommand(deviceId: string, payload: any): Promise<ApiResult>;
  reconfigureDevice(deviceId: string, payload: { mode: string }): Promise<ApiResult>;
  setDeviceIcon(deviceId: string, icon: string): Promise<ApiResult>;
  deleteDevice(deviceId: string, force?: boolean): Promise<ApiResult>;
  listErsDevices(): Promise<ApiResult>;
  createErsDevice(payload: { name: string }): Promise<ApiResult>;
  setErsDeviceBindings(id: string, ids: string[]): Promise<ApiResult>;
  setErsDeviceTags(id: string, ids: string[]): Promise<ApiResult>;
  listErsGroups(): Promise<ApiResult>;
  createErsGroup(payload: { name: string; device_ids: string[] }, key?: string): Promise<ApiResult>;
  listErsRooms(): Promise<ApiResult>;
  createErsRoom(payload: { name: string; meta: object }): Promise<ApiResult>;
  patchErsRoom(id: string, patch: object): Promise<ApiResult>;
  patchErsDevice(id: string, patch: object): Promise<ApiResult>;
  listErsTags(): Promise<ApiResult>;
  createErsTag(payload: { name: string }): Promise<ApiResult>;
  deleteErsTag(id: string): Promise<ApiResult>;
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

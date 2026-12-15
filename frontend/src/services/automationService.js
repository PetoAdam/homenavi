import http from './httpClient';
import { apiPaths } from '../core/api/apiPaths';

export async function listWorkflows(token) {
  return http.get(apiPaths.automationWorkflows, { token });
}

export async function getNodes(token) {
  return http.get('/api/automation/nodes', { token });
}

export async function createWorkflow(payload, token) {
  return http.post(apiPaths.automationWorkflows, payload, { token });
}

export async function updateWorkflow(id, payload, token) {
  return http.put(`/api/automation/workflows/${id}`, payload, { token });
}

export async function reorderWorkflows(ids, token) {
  return http.post('/api/automation/workflows/reorder', { ids }, { token });
}

export async function enableWorkflow(id, token) {
  return http.post(apiPaths.automationWorkflowEnable(id), {}, { token });
}

export async function disableWorkflow(id, token) {
  return http.post(apiPaths.automationWorkflowDisable(id), {}, { token });
}

export async function runWorkflow(id, token) {
  return http.post(apiPaths.automationWorkflowRun(id), {}, { token });
}

export async function listRuns(id, token, limit) {
  const q = Number.isFinite(limit) && limit > 0 ? `?limit=${encodeURIComponent(limit)}` : '';
  return http.get(`${apiPaths.automationWorkflowRuns(id)}${q}`, { token });
}

export async function getRun(runId, token) {
  return http.get(apiPaths.automationRun(runId), { token });
}

export async function deleteWorkflow(id, token) {
  return http.del(`/api/automation/workflows/${id}`, { token });
}

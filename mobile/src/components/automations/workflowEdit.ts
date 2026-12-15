import { readWorkflowGraph } from './workflowGraph';

type RecordValue = Record<string, any>;
const record = (value: unknown): value is RecordValue => !!value && typeof value === 'object' && !Array.isArray(value);
const emailKeys = new Set(['user_ids', 'target_roles', 'subject', 'message', 'recipients']);

export function parseDefinition(value: unknown): RecordValue {
  const parsed = typeof value === 'string' ? JSON.parse(value) : value;
  if (!record(parsed) || !readWorkflowGraph(parsed).valid || !parsed.nodes.length) throw new Error('This workflow cannot be edited safely.');
  return parsed;
}

// The server re-encodes the graph and email payloads as Go structs.
export function assertPreservable(definition: RecordValue) {
  const extra = (value: RecordValue, allowed: string[]) => Object.keys(value).some((key) => !allowed.includes(key));
  if (extra(definition, ['version', 'nodes', 'edges'])) throw new Error('Saving would remove unsupported workflow fields. Edit this workflow elsewhere.');
  for (const node of definition.nodes) {
    if (extra(node, ['id', 'kind', 'x', 'y', 'data'])) throw new Error('Saving would remove unsupported node fields. Edit this workflow elsewhere.');
    if (node.id !== node.id.trim() || node.kind !== node.kind.trim()) throw new Error('Saving would change node identifiers. Edit this workflow elsewhere.');
    if (node.kind.toLowerCase() === 'action.notify_email' && record(node.data)) {
      if (Object.keys(node.data).some((key) => !emailKeys.has(key)) || (Array.isArray(node.data.recipients) && node.data.recipients.some((recipient: unknown) => !record(recipient) || extra(recipient, ['user_id', 'email', 'user_name'])))) {
        throw new Error('Saving would remove unsupported email fields. Edit this workflow elsewhere.');
      }
    }
  }
  if ((definition.edges || []).some((edge: RecordValue) => extra(edge, ['from', 'to']) || edge.from !== edge.from.trim() || edge.to !== edge.to.trim())) throw new Error('Saving would remove or change unsupported connection fields. Edit this workflow elsewhere.');
}

export function validateWorkflow(definition: RecordValue) {
  const graph = readWorkflowGraph(definition);
  if (!graph.valid || !graph.nodes.length) throw new Error('Workflow graph is invalid.');
  const text = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
  for (const node of graph.nodes) {
    const kind = node.kind.toLowerCase();
    const data = record(node.data) ? node.data : {};
    if (kind !== 'trigger.manual' && !record(node.data)) throw new Error(`${node.id}: configuration must be an object.`);
    const typeFields: Record<string, Record<string, string>> = {
      'trigger.schedule': { cron: 'string', cooldown_sec: 'integer' },
      'trigger.device_state': { targets: 'object', key: 'string', op: 'string', cooldown_sec: 'integer', ignore_retained: 'boolean', capability_id: 'string', aggregation: 'string', debounce_sec: 'integer', conditions: 'conditions' },
      'action.send_command': { targets: 'object', command: 'string', args: 'object', wait_for_result: 'boolean', result_timeout_sec: 'integer', capability_id: 'string' },
      'action.integration': { integration_id: 'string', action_id: 'string', input: 'object', timeout_sec: 'integer' },
      'action.notify_email': { user_ids: 'strings', target_roles: 'strings', subject: 'string', message: 'string', recipients: 'recipients' },
      'logic.if': { path: 'string', op: 'string' },
      'logic.for': { count: 'integer' },
      'logic.sleep': { duration_sec: 'number' },
    };
    const isType = (value: any, type: string): boolean => value == null
      || (type === 'integer' ? Number.isSafeInteger(value)
        : type === 'object' ? record(value)
          : type === 'strings' ? Array.isArray(value) && value.every((item) => typeof item === 'string')
            : type === 'conditions' ? Array.isArray(value) && value.every((item) => record(item) && typeof item.key === 'string' && typeof item.op === 'string' && text(item.key) && ['exists', 'changed', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte'].includes(item.op.toLowerCase().trim()))
              : type === 'recipients' ? Array.isArray(value) && value.every((item) => record(item) && ['user_id', 'email', 'user_name'].every((key) => item[key] == null || typeof item[key] === 'string'))
                : typeof value === type);
    for (const [key, type] of Object.entries(typeFields[kind] || {})) {
      if (!isType(data[key], type)) throw new Error(`${node.id}: ${key} has an invalid type.`);
    }
    if (kind === 'trigger.schedule' && !text(data.cron)) throw new Error(`${node.id}: cron is required.`);
    if (kind === 'trigger.device_state' || kind === 'action.send_command') {
      const targets = data.targets;
      if (record(targets) && (!isType(targets.type, 'string') || !isType(targets.ids, 'strings') || !isType(targets.selector, 'string'))) throw new Error(`${node.id}: targets have invalid types.`);
      const ids = record(targets) && Array.isArray(targets.ids) ? targets.ids.filter(text) : [];
      if (!record(targets) || !((targets.type === 'device' && ids.length > 0) || (targets.type === 'selector' && text(targets.selector)))) throw new Error(`${node.id}: provide valid device or selector targets.`);
      if (kind === 'action.send_command' && data.wait_for_result && (targets.type !== 'device' || new Set(ids.map((id: string) => id.trim())).size !== 1 || graph.edges.some((edge) => edge.from === node.id))) throw new Error(`${node.id}: waiting for a result requires one device and no outgoing connections.`);
    }
    if (kind === 'trigger.device_state' && data.op && !['exists', 'changed', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte'].includes(String(data.op).toLowerCase().trim())) throw new Error(`${node.id}: unsupported operator.`);
    if (kind === 'trigger.device_state' && text(data.capability_id) && ((data.aggregation && !['any', 'all', 'each'].includes(String(data.aggregation).toLowerCase().trim())) || data.debounce_sec < 0)) throw new Error(`${node.id}: invalid aggregation or debounce.`);
    if (kind === 'logic.if' && (!text(data.path) || (data.op && !['exists', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte'].includes(String(data.op).toLowerCase().trim())))) throw new Error(`${node.id}: a path and valid operator are required.`);
    if (kind === 'logic.sleep' && (typeof data.duration_sec !== 'number' || !Number.isFinite(data.duration_sec) || data.duration_sec < 0)) throw new Error(`${node.id}: duration must be non-negative.`);
    if (kind === 'logic.for' && (!Number.isInteger(data.count) || data.count < 0)) throw new Error(`${node.id}: iterations must be a non-negative integer.`);
    if (kind === 'action.integration' && (!text(data.integration_id) || !text(data.action_id))) throw new Error(`${node.id}: integration and action IDs are required.`);
    if (kind === 'action.integration' && data.timeout_sec < 0) throw new Error(`${node.id}: timeout must be non-negative.`);
    if (kind === 'action.notify_email' && (!text(data.subject) || !text(data.message) || !((Array.isArray(data.user_ids) && data.user_ids.some(text)) || (Array.isArray(data.target_roles) && data.target_roles.some(text))))) throw new Error(`${node.id}: email recipients, subject and message are required.`);
    if (kind === 'action.notify_email' && ((data.user_ids || []).some((id: string) => !text(id)) || (data.target_roles || []).some((role: string) => text(role) && !['admin', 'resident'].includes(role.toLowerCase().trim())))) throw new Error(`${node.id}: invalid email recipients.`);
    if (!['trigger.manual', 'trigger.schedule', 'trigger.device_state', 'action.send_command', 'action.notify_email', 'action.integration', 'logic.if', 'logic.for', 'logic.sleep'].includes(kind)) throw new Error(`${node.id}: unsupported node type.`);
  }
}
export function replaceNodeData(definition: RecordValue, id: string, data: unknown): RecordValue {
  if (!record(data)) throw new Error('Configuration must be a JSON object.');
  return { ...definition, nodes: definition.nodes.map((node: RecordValue) => node.id === id ? { ...node, data } : node) };
}

export function addConnection(definition: RecordValue, from: string, to: string): RecordValue {
  const graph = readWorkflowGraph(definition);
  const source = graph.nodes.find((node) => node.id === from);
  const target = graph.nodes.find((node) => node.id === to);
  if (!graph.valid || !source || !target) throw new Error('Connection endpoints are unavailable.');
  if (from === to) throw new Error('A node cannot connect to itself.');
  if (target.kind.toLowerCase().startsWith('trigger.')) throw new Error('Triggers cannot have incoming connections.');
  if (graph.edges.some((edge) => edge.from === from && edge.to === to)) throw new Error('These nodes are already connected.');
  if (source.kind.toLowerCase() === 'action.send_command' && record(source.data) && source.data.wait_for_result) throw new Error('A command waiting for a result must be a leaf node.');
  const outgoing = graph.edges.filter((edge) => edge.from === from);
  if (['logic.if', 'logic.for'].includes(source.kind.toLowerCase()) && outgoing.length >= 2) throw new Error('This branch already has two connections.');
  const next = { ...definition, edges: [...(definition.edges || []), { from, to }] };
  if (!readWorkflowGraph(next).valid) throw new Error('This connection would create a cycle.');
  return next;
}

export function removeConnection(definition: RecordValue, index: number): RecordValue {
  if (!Array.isArray(definition.edges) || index < 0 || index >= definition.edges.length) throw new Error('Connection no longer exists.');
  return { ...definition, edges: definition.edges.filter((_: unknown, i: number) => i !== index) };
}

function stable(value: any): any {
  if (Array.isArray(value)) return value.map(stable);
  if (record(value)) return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  return value;
}

export function sameDefinition(a: unknown, b: unknown): boolean {
  try { return JSON.stringify(stable(parseDefinition(a))) === JSON.stringify(stable(parseDefinition(b))); } catch { return false; }
}

type ApiResult = { success: boolean; status: number; data?: any; error?: string };
export type WorkflowClient = { getWorkflow: (id: string) => Promise<ApiResult>; updateWorkflow: (id: string, definition: unknown) => Promise<ApiResult> };

export async function saveWorkflow(client: WorkflowClient, id: string, baseline: unknown, definition: unknown): Promise<unknown> {
  const parsed = parseDefinition(definition);
  assertPreservable(parsed);
  validateWorkflow(parsed);
  const current = await client.getWorkflow(id);
  if (!current.success) throw new Error(current.error || 'Could not check the current workflow.');
  if (!sameDefinition(current.data?.definition, baseline)) throw new Error('Workflow changed on the server. Reopen it before saving; your changes were not sent.');
  const result = await client.updateWorkflow(id, parsed);
  if (!result.success) throw new Error(result.status === 409 ? 'Workflow conflict. Reopen it before saving.' : result.error || 'Workflow could not be saved.');
  if (!result.data?.definition) throw new Error('The server did not return the saved workflow. Reopen it to verify the result.');
  return result.data.definition;
}

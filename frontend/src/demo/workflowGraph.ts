export type WorkflowNode = {
  id: string;
  kind: string;
  x: number;
  y: number;
  data: unknown;
};

export type WorkflowEdge = { from: string; to: string; label: string };
export type WorkflowGraph = { nodes: WorkflowNode[]; edges: WorkflowEdge[]; valid: boolean };
export type WorkflowField = { label: string; value: string };

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function workflowFields(data: unknown): WorkflowField[] {
  const fields: WorkflowField[] = [];
  if (data == null) return fields;
  const label = (key: string) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
  const walk = (value: unknown, path: string[]) => {
    if (Array.isArray(value)) {
      if (!value.length) fields.push({ label: path.join(' · ') || 'Value', value: '[]' });
      value.forEach((item, index) => walk(item, [...path, String(index + 1)]));
      return;
    }
    const record = object(value);
    if (record) {
      const entries = Object.entries(record);
      if (!entries.length && path.length) fields.push({ label: path.join(' · '), value: '{}' });
      entries.forEach(([key, item]) => {
        if (!path.length && key === 'ui') return;
        walk(item, [...path, label(key)]);
      });
      return;
    }
    if (value !== undefined) fields.push({ label: path.join(' · ') || 'Value', value: value === null ? 'null' : String(value) });
  };
  walk(data, []);
  return fields;
}

export function readWorkflowGraph(definition: unknown): WorkflowGraph {
  if (typeof definition === 'string') {
    try { definition = JSON.parse(definition); } catch { return { nodes: [], edges: [], valid: false }; }
  }
  const raw = object(definition);
  const invalid = (): WorkflowGraph => ({ nodes: [], edges: [], valid: false });
  if (!raw || raw.version !== 'automation' || !Array.isArray(raw.nodes) || (raw.edges !== null && !Array.isArray(raw.edges))) return invalid();
  const ids = new Set<string>();
  const nodes: WorkflowNode[] = [];
  for (const value of raw.nodes) {
    const node = object(value);
    if (!node || typeof node.id !== 'string' || !node.id.trim() || typeof node.kind !== 'string' || !node.kind.trim()
      || typeof node.x !== 'number' || !Number.isFinite(node.x) || typeof node.y !== 'number' || !Number.isFinite(node.y)) return invalid();
    const id = node.id.trim();
    if (ids.has(id)) return invalid();
    ids.add(id);
    nodes.push({ id, kind: node.kind.trim(), x: node.x, y: node.y, data: node.data });
  }
  const kinds = new Map(nodes.map((node) => [node.id, node.kind.toLowerCase()]));
  const counts = new Map<string, number>();
  const edges: WorkflowEdge[] = [];
  for (const value of raw.edges || []) {
    const edge = object(value);
    if (!edge || typeof edge.from !== 'string' || typeof edge.to !== 'string') return invalid();
    const from = edge.from.trim(), to = edge.to.trim();
    if (!ids.has(from) || !ids.has(to) || from === to) return invalid();
    const index = counts.get(from) || 0;
    counts.set(from, index + 1);
    const kind = kinds.get(from);
    const label = kind === 'logic.if' ? (['Then', 'Else'][index] || 'Unused') : kind === 'logic.for' ? (['Body', 'After'][index] || 'Unused') : '';
    edges.push({ from, to, label });
  }
  const incoming = new Map(nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(nodes.map((node) => [node.id, [] as string[]]));
  edges.forEach(({ from, to }) => {
    incoming.set(to, incoming.get(to)! + 1);
    outgoing.get(from)!.push(to);
  });
  const ready = nodes.filter((node) => incoming.get(node.id) === 0).map((node) => node.id);
  for (let i = 0; i < ready.length; i += 1) {
    outgoing.get(ready[i])!.forEach((to) => {
      const count = incoming.get(to)! - 1;
      incoming.set(to, count);
      if (count === 0) ready.push(to);
    });
  }
  if (ready.length !== nodes.length || (nodes.length > 0 && !nodes.some((node) => node.kind.toLowerCase().startsWith('trigger.')))) return invalid();
  return { nodes, edges, valid: true };
}

export function workflowNodeTitle(kind: string): string {
  const titles: Record<string, string> = {
    'trigger.manual': 'Manual trigger', 'trigger.schedule': 'Schedule', 'trigger.device_state': 'Device state',
    'action.send_command': 'Device command', 'action.integration': 'Integration action', 'action.notify_email': 'Email',
    'logic.if': 'If', 'logic.for': 'For loop', 'logic.sleep': 'Wait',
  };
  return titles[kind.toLowerCase()] || kind.replace(/[._]/g, ' ');
}

export function workflowNodeSummary(node: WorkflowNode): string {
  const data = object(node.data) || {};
  const text = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  switch (node.kind.toLowerCase()) {
    case 'trigger.manual': return 'Manual';
    case 'trigger.schedule': return text(data.cron) || node.id;
    case 'trigger.device_state': return text(data.key) || node.id;
    case 'action.send_command': return text(data.command) || text(data.capability_id) || node.id;
    case 'action.integration': return text(data.action_id) || node.id;
    case 'action.notify_email': return text(data.subject) || node.id;
    case 'logic.if': return text(data.path) || node.id;
    case 'logic.sleep': return data.duration_sec != null ? `${text(data.duration_sec)} seconds` : node.id;
    case 'logic.for': return data.count != null ? `${text(data.count)} times` : node.id;
    default: return node.id;
  }
}

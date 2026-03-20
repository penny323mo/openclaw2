/**
 * OpenClaw Worker Adapter — Phase 7A Types
 *
 * These types define the adapter-side work item model and worker identity mapping.
 * They are derived from, but intentionally decoupled from, the control-plane types.
 */

export const WORK_ITEM_STATUSES = ['queued', 'claimed', 'started', 'completed', 'failed', 'stale'] as const;
export type WorkItemStatus = (typeof WORK_ITEM_STATUSES)[number];

export const OPENCLAW_ADAPTER_AUDIT_TYPES = [
  'openclaw_work_item_published',
  'openclaw_worker_claim_received',
  'openclaw_worker_started',
  'openclaw_worker_heartbeat',
  'openclaw_worker_result_received',
  'openclaw_worker_validation_received',
  'openclaw_adapter_ingest_error',
  'openclaw_adapter_stale_item',
] as const;
export type OpenClawAdapterAuditType = (typeof OPENCLAW_ADAPTER_AUDIT_TYPES)[number];

/** Adapter-side work item — derived from control-plane TaskRecord */
export interface OpenClawWorkItem {
  workItemId: string;
  taskId: string;
  title: string;
  summary: string;
  priority: string;
  requiredRole: string;
  requiredCapabilities: string[];
  source: string;
  createdAt: string;
  status: WorkItemStatus;
  claimedByWorkerId: string | null;
  claimedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

/** OpenClaw worker identity mapping */
export interface OpenClawWorkerMapping {
  openclawWorkerId: string;
  displayName: string;
  workerType: string;
  role: string;
  capabilities: string[];
  mappedAgentId: string | null;
}

/** File-based transport: worker claim event */
export interface WorkerClaimEvent {
  type: 'claim';
  workerId: string;
  workItemId: string;
  timestamp: string;
}

/** File-based transport: worker execution start event */
export interface WorkerStartEvent {
  type: 'start';
  workerId: string;
  workItemId: string;
  timestamp: string;
}

/** File-based transport: worker heartbeat event */
export interface WorkerHeartbeatEvent {
  type: 'heartbeat';
  workerId: string;
  currentWorkItemId: string | null;
  timestamp: string;
}

/** File-based transport: worker result event */
export interface WorkerResultEvent {
  type: 'result';
  workerId: string;
  workItemId: string;
  summary: string;
  artifacts: string[];
  timestamp: string;
}

/** File-based transport: worker validation event */
export interface WorkerValidationEvent {
  type: 'validation';
  workerId: string;
  workItemId: string;
  summary: string;
  issuesFound: string[];
  confidenceScore: number;
  timestamp: string;
}

export type WorkerEvent =
  | WorkerClaimEvent
  | WorkerStartEvent
  | WorkerHeartbeatEvent
  | WorkerResultEvent
  | WorkerValidationEvent;

/** Adapter audit entry */
export interface AdapterAuditEntry {
  id: string;
  createdAt: string;
  eventType: OpenClawAdapterAuditType;
  workerId: string | null;
  taskId: string | null;
  workItemId: string | null;
  detail: string;
}

/** Adapter state exposed to UI */
export interface OpenClawAdapterState {
  enabled: boolean;
  mode: string;
  queueDir: string | null;
  lastPollAt: string | null;
  publishedWorkItems: OpenClawWorkItem[];
  workerMappings: OpenClawWorkerMapping[];
  auditTrail: AdapterAuditEntry[];
}

/** Default worker identity mappings */
export const DEFAULT_WORKER_MAPPINGS: OpenClawWorkerMapping[] = [
  {
    openclawWorkerId: 'openclaw-coder-01',
    displayName: 'OpenClaw Coder',
    workerType: 'openclaw-agent',
    role: 'coder',
    capabilities: ['build', 'test', 'coding'],
    mappedAgentId: 'agent-build-01',
  },
  {
    openclawWorkerId: 'openclaw-reviewer-01',
    displayName: 'OpenClaw Reviewer',
    workerType: 'openclaw-agent',
    role: 'reviewer',
    capabilities: ['validation', 'review'],
    mappedAgentId: 'agent-review-01',
  },
  {
    openclawWorkerId: 'openclaw-designer-01',
    displayName: 'OpenClaw Designer',
    workerType: 'openclaw-agent',
    role: 'designer',
    capabilities: ['design', 'ux'],
    mappedAgentId: 'agent-idea-01',
  },
  {
    openclawWorkerId: 'openclaw-sprinter-01',
    displayName: 'OpenClaw Sprinter',
    workerType: 'openclaw-agent',
    role: 'sprinter',
    capabilities: ['build', 'test', 'coding', 'integration'],
    mappedAgentId: 'agent-integration-01',
  },
  {
    openclawWorkerId: 'openclaw-main-01',
    displayName: 'OpenClaw Main',
    workerType: 'openclaw-agent',
    role: 'main',
    capabilities: ['operations', 'scheduling'],
    mappedAgentId: 'agent-operator-01',
  },
];

export const TASK_SOURCES = ['human', 'agent_idea', 'scheduled', 'follow_up'] as const;
export const TASK_ENTRY_SOURCES = ['human', 'approved_proposal', 'system'] as const;
export const TASK_PRIORITIES = ['P1', 'P2', 'P3', 'P4'] as const;
export const TASK_STATUSES = [
  'created',
  'queued',
  'claimed',
  'executing',
  'submitted',
  'review',
  'approved',
  'rejected',
  'revision_requested',
  'blocked',
  'failed',
  'archived',
  'in_progress',
  'submitted_for_peer_review',
  'peer_approved',
  'peer_revision_requested',
  'ready_for_human_review',
  'done',
] as const;
export const TASK_MODES = ['force_assigned', 'self_claimable'] as const;
export const AGENT_ROLES = [
  'builder',
  'researcher',
  'reviewer',
  'scheduler',
  'idea_agent',
  'operator',
  'integration',
  'any',
] as const;
export const AGENT_STATUSES = ['idle', 'reserved', 'executing', 'reviewing', 'offline', 'degraded'] as const;
export const AGENT_AVAILABILITIES = ['available', 'limited', 'unavailable'] as const;
export const ADAPTER_MODES = ['mock', 'probe', 'live'] as const;
export const PRESENCE_STATES = ['present', 'idle', 'busy', 'missing'] as const;
export const OPENCLAW_SYNC_STATES = ['idle', 'ok', 'degraded', 'error'] as const;
export const DIAGNOSTIC_STATUSES = ['ok', 'warn', 'error'] as const;
export const REVIEW_DECISIONS = ['approve', 'reject', 'request_revision'] as const;
export const RESULT_REVIEW_STATUSES = ['pending_review', 'approved', 'rejected', 'revision_requested'] as const;
export const PEER_REVIEW_STATUSES = ['pending_peer_review', 'peer_approved', 'peer_revision_requested'] as const;
export const EVENT_LEVELS = ['info', 'warn', 'error'] as const;
export const EVENT_AREAS = ['runtime', 'task', 'review', 'scheduler', 'openclaw', 'agent', 'forum', 'governance', 'agent_loop', 'execution_bridge'] as const;
export const AGENT_SKILLS = ['coding', 'research', 'validation', 'scheduling', 'design', 'operations', 'integration'] as const;
export const AGENT_LOOP_ACTION_TYPES = ['forum_reply', 'consultation_response', 'proposal_created', 'task_claimed', 'peer_validation'] as const;
export const HEALTH_LEVELS = ['healthy', 'degraded', 'critical'] as const;
export const TASK_ACTIONS = ['requeue', 'archive', 'block', 'allow_self_claim'] as const;
export const BRIDGE_DISPATCH_OUTCOMES = [
  'not_requested',
  'pending',
  'accepted',
  'delivered',
  'rejected',
  'failed',
  'timeout',
  'unsupported',
  'unavailable',
] as const;
export const BRIDGE_WRITE_CAPABILITY_STATES = ['available', 'degraded', 'read_only', 'unavailable'] as const;
export const THREAD_TYPES = ['work', 'proposal', 'consultation', 'social'] as const;
export const THREAD_STATUSES = ['open', 'resolved', 'proposal_created', 'task_created', 'closed'] as const;
export const THREAD_COMMENT_AUTHOR_TYPES = ['human', 'agent', 'system'] as const;
export const THREAD_COMMENT_INTENTS = [
  'discussion',
  'proposal',
  'status_update',
  'task_result',
  'peer_review',
  'consultation',
] as const;
export const PROPOSAL_TYPES = ['task', 'claim'] as const;
export const PROPOSAL_APPROVAL_STATUSES = [
  'proposed',
  'waiting_approval',
  'approved',
  'rejected',
  'converted_to_task',
] as const;
export const PROPOSAL_ORIGIN_TYPES = ['thread', 'agent', 'human'] as const;
export const WORKER_STATUSES = ['idle', 'claiming', 'executing', 'validating', 'offline', 'degraded'] as const;
export const WORKER_HEALTH_STATES = ['alive', 'late', 'stale', 'dead'] as const;
export const EXECUTION_ORIGINS = ['control_plane', 'execution_plane'] as const;
export const EXECUTION_AUDIT_TYPES = [
  'worker_registered',
  'worker_unregistered',
  'worker_heartbeat',
  'worker_claimed_task',
  'execution_started',
  'execution_progress',
  'execution_result_submitted',
  'validation_submitted',
  'worker_stale',
  'worker_dead',
  'worker_recovered',
] as const;

export type AgentSkill = (typeof AGENT_SKILLS)[number];
export type AgentLoopActionType = (typeof AGENT_LOOP_ACTION_TYPES)[number];
export type WorkerStatus = (typeof WORKER_STATUSES)[number];
export type WorkerHealthState = (typeof WORKER_HEALTH_STATES)[number];
export type ExecutionOrigin = (typeof EXECUTION_ORIGINS)[number];
export type ExecutionAuditType = (typeof EXECUTION_AUDIT_TYPES)[number];

export type TaskSource = (typeof TASK_SOURCES)[number];
export type TaskEntrySource = (typeof TASK_ENTRY_SOURCES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskMode = (typeof TASK_MODES)[number];
export type AgentRole = (typeof AGENT_ROLES)[number];
export type AgentStatus = (typeof AGENT_STATUSES)[number];
export type AgentAvailability = (typeof AGENT_AVAILABILITIES)[number];
export type AdapterMode = (typeof ADAPTER_MODES)[number];
export type PresenceState = (typeof PRESENCE_STATES)[number];
export type OpenClawSyncState = (typeof OPENCLAW_SYNC_STATES)[number];
export type DiagnosticStatus = (typeof DIAGNOSTIC_STATUSES)[number];
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];
export type ResultReviewStatus = (typeof RESULT_REVIEW_STATUSES)[number];
export type PeerReviewStatus = (typeof PEER_REVIEW_STATUSES)[number];
export type EventLevel = (typeof EVENT_LEVELS)[number];
export type EventArea = (typeof EVENT_AREAS)[number];
export type HealthLevel = (typeof HEALTH_LEVELS)[number];
export type TaskAction = (typeof TASK_ACTIONS)[number];
export type BridgeDispatchOutcome = (typeof BRIDGE_DISPATCH_OUTCOMES)[number];
export type BridgeWriteCapabilityState = (typeof BRIDGE_WRITE_CAPABILITY_STATES)[number];
export type ThreadType = (typeof THREAD_TYPES)[number];
export type ThreadStatus = (typeof THREAD_STATUSES)[number];
export type ThreadCommentAuthorType = (typeof THREAD_COMMENT_AUTHOR_TYPES)[number];
export type ThreadCommentIntent = (typeof THREAD_COMMENT_INTENTS)[number];
export type ProposalType = (typeof PROPOSAL_TYPES)[number];
export type ProposalApprovalStatus = (typeof PROPOSAL_APPROVAL_STATUSES)[number];
export type ProposalOriginType = (typeof PROPOSAL_ORIGIN_TYPES)[number];

export interface DispatchTaskAssignmentRequest {
  taskId: string;
  taskTitle: string;
  taskPriority: TaskPriority;
  requestedRole: AgentRole;
  assignedAgentId: string;
  assignedAgentName: string;
  providerAgentKey: string | null;
  requestedAt: string;
  attempt: number;
  metadata: Record<string, string | number | boolean | null>;
}

export interface DispatchTaskAssignmentResponse {
  requestId: string;
  taskId: string;
  agentId: string;
  outcome: BridgeDispatchOutcome;
  transport: string;
  requestedMode: AdapterMode;
  activeMode: AdapterMode;
  fallbackMode: AdapterMode | null;
  isFallback: boolean;
  acceptedAt: string | null;
  completedAt: string;
  reason: string | null;
  retryEligible: boolean;
  metadata: Record<string, string | number | boolean | null>;
}

export interface TaskDispatchAttemptRecord {
  id: string;
  requestedAt: string;
  completedAt: string | null;
  outcome: BridgeDispatchOutcome;
  transport: string;
  requestedMode: AdapterMode;
  activeMode: AdapterMode;
  fallbackMode: AdapterMode | null;
  isFallback: boolean;
  acceptedAt: string | null;
  reason: string | null;
  retryEligible: boolean;
  metadata: Record<string, string | number | boolean | null>;
}

export interface TaskBridgeDispatchState {
  status: BridgeDispatchOutcome;
  dispatchRequestedAt: string | null;
  lastAttemptAt: string | null;
  lastCompletedAt: string | null;
  acceptedAt: string | null;
  lastRequestId: string | null;
  lastOutcomeReason: string | null;
  transport: string | null;
  requestedMode: AdapterMode | null;
  activeMode: AdapterMode | null;
  fallbackMode: AdapterMode | null;
  isFallback: boolean;
  retryEligible: boolean;
  history: TaskDispatchAttemptRecord[];
}

export interface OpenClawWriteCapabilities {
  dispatchTaskAssignment: BridgeWriteCapabilityState;
  writable: boolean;
  transport: string;
  detail: string;
  strict: boolean;
  fallbackMode: AdapterMode | null;
}

export interface OpenClawLastDispatchSummary {
  taskId: string;
  agentId: string;
  outcome: BridgeDispatchOutcome;
  completedAt: string;
  transport: string;
  requestedMode: AdapterMode;
  activeMode: AdapterMode;
  fallbackMode: AdapterMode | null;
  isFallback: boolean;
  reason: string | null;
}

export interface WorkspaceState {
  id: string;
  name: string;
  mission: string;
  operatingStatus: string;
  health: HealthLevel;
  activeObjective: string;
  warnings: string[];
  incidents: string[];
}

export interface TaskRecord {
  id: string;
  title: string;
  description: string;
  source: TaskSource;
  taskSource: TaskEntrySource;
  priority: TaskPriority;
  status: TaskStatus;
  mode: TaskMode;
  requestedRole: AgentRole;
  assignedAgentId: string | null;
  claimedByAgentId: string | null;
  parentTaskId: string | null;
  discussionThreadId: string | null;
  originThreadId: string | null;
  workshopThreadId: string | null;
  consultationIds: string[];
  createdFromProposalId: string | null;
  taskOwnerAgentId: string | null;
  collaboratorAgentIds: string[];
  validatorAgentId: string | null;
  resultId: string | null;
  tags: string[];
  blockedReason: string | null;
  createdAt: string;
  updatedAt: string;
  claimStartedAt: string | null;
  executionStartedAt: string | null;
  executionDueAt: string | null;
  submittedAt: string | null;
  peerReviewDueAt: string | null;
  peerReviewedAt: string | null;
  humanReviewQueuedAt: string | null;
  reviewReadyAt: string | null;
  latestPeerReviewComment: string | null;
  bridgeDispatch: TaskBridgeDispatchState;
  executionOrigin: ExecutionOrigin;
  executionProgress: ExecutionProgressEntry | null;
  executionWorkerId: string | null;
}

export interface ResultRecord {
  id: string;
  taskId: string;
  agentId: string;
  summary: string;
  artifacts: string[];
  proof: string[];
  validationNotes: string[];
  createdAt: string;
  updatedAt: string;
  reviewStatus: ResultReviewStatus;
  reviewerComment: string | null;
  peerReviewStatus: PeerReviewStatus;
  peerReviewerAgentId: string | null;
  peerReviewerComment: string | null;
  peerReviewedAt: string | null;
  peerReviewMode: 'deterministic' | 'manual' | 'agent_loop' | null;
  validationReportId: string | null;
}

export interface AgentStats {
  completed: number;
  approved: number;
  rejected: number;
  revisionsRequested: number;
  failed: number;
}

export interface AgentRecord {
  id: string;
  name: string;
  role: Exclude<AgentRole, 'any'>;
  status: AgentStatus;
  providerAgentKey: string | null;
  currentTaskId: string | null;
  lastHeartbeatAt: string;
  uptimeStartedAt: string;
  selfClaimEnabled: boolean;
  capacity: number;
  availabilityNote: string;
  runtimeAvailability: AgentAvailability;
  availabilityReason: string | null;
  routingEligible: boolean;
  presenceState: PresenceState;
  lastPresenceAt: string | null;
  adapterSessionId: string;
  recentTaskIds: string[];
  stats: AgentStats;
}

export interface SchedulerJobRecord {
  id: string;
  key: string;
  name: string;
  description: string;
  cadenceSeconds: number;
  source: TaskSource;
  status: 'active' | 'paused';
  lastRunAt: string | null;
  nextRunAt: string;
  lastOutcome: string | null;
  lastCreatedTaskId: string | null;
}

export interface EventRecord {
  id: string;
  createdAt: string;
  level: EventLevel;
  area: EventArea;
  message: string;
  entityType: 'task' | 'agent' | 'result' | 'job' | 'workspace' | 'proposal' | 'thread' | 'consultation' | null;
  entityId: string | null;
  meta: Record<string, string | number | boolean | null>;
}

export interface GatewayHealth {
  status: HealthLevel;
  connection: 'connected' | 'degraded' | 'disconnected';
  latencyMs: number;
  lastCheckedAt: string;
  lastSuccessfulCheckAt: string | null;
  adapterVersion: string;
  probeUrl: string | null;
  detail: string;
}

export interface PresenceSignal {
  agentId: string | null;
  agentName: string;
  sessionId: string;
  state: PresenceState;
  lastSeenAt: string;
  source: 'runtime' | 'session' | 'gateway';
  mappedRuntimeAgentId: string | null;
  detail: string;
}

export interface OpenClawDiagnostic {
  id: string;
  label: string;
  status: DiagnosticStatus;
  summary: string;
  detail: string | null;
  source: string;
  updatedAt: string;
}

export interface OpenClawCommandCheck {
  id: string;
  command: string;
  ok: boolean;
  summary: string;
  durationMs: number | null;
  updatedAt: string;
  error: string | null;
}

export interface TaskRoutingHint {
  taskId: string;
  recommendedAgentId: string | null;
  assignableAgentIds: string[];
  unavailableAgentIds: string[];
  warning: string | null;
  blockedReason: string | null;
}

export interface ThreadRoutingSuggestion {
  role: Exclude<AgentRole, 'any'>;
  reason: string;
  confidence: number;
  suggestedAgentIds: string[];
  watch: boolean;
  matchingTags: string[];
}

export interface ThreadRecord {
  id: string;
  title: string;
  body: string;
  type: ThreadType;
  createdBy: string;
  createdByType: ThreadCommentAuthorType;
  createdAt: string;
  status: ThreadStatus;
  tags: string[];
  linkedTaskIds: string[];
  linkedProposalIds: string[];
  primaryTaskId: string | null;
  consultationId: string | null;
  originThreadId: string | null;
  latestDecision: string | null;
  latestDecisionAt: string | null;
  commentCount: number;
  lastActivityAt: string;
  closedAt: string | null;
  autoClosed: boolean;
  suggestions: ThreadRoutingSuggestion[];
}

export interface ThreadCommentMetadata {
  confidence?: number;
  intent?: ThreadCommentIntent;
  derivedTaskId?: string | null;
  proposalId?: string | null;
  taskStatus?: TaskStatus | null;
  taskSource?: TaskEntrySource | null;
  reviewDecision?: ReviewDecision | null;
  proposalStatus?: ProposalApprovalStatus | null;
  threadStatus?: ThreadStatus | null;
  consultationId?: string | null;
  consultationDecision?: string | null;
  peerReviewStatus?: PeerReviewStatus | null;
  validationMode?: 'deterministic' | 'manual' | null;
  seeded?: boolean;
  mock?: boolean;
  summaryLabel?: string | null;
}

export interface ThreadCommentRecord {
  id: string;
  threadId: string;
  authorType: ThreadCommentAuthorType;
  authorId: string;
  body: string;
  createdAt: string;
  metadata?: ThreadCommentMetadata;
}

export interface ProposalRecord {
  id: string;
  commentId: string | null;
  type: ProposalType;
  originType: ProposalOriginType;
  createdBy: string;
  createdByType: ThreadCommentAuthorType;
  createdFromThreadId: string | null;
  title: string;
  description: string;
  approvalStatus: ProposalApprovalStatus;
  approvedBy: string | null;
  createdTaskId: string | null;
  suggestedRole: AgentRole;
  assignedAgentId: string | null;
  createdAt: string;
  updatedAt: string;
  submittedForApprovalAt: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  seeded: boolean;
  mock: boolean;
}

export interface ConsultationRecord {
  id: string;
  threadId: string;
  taskId: string;
  initiatorAgentId: string;
  question: string;
  suggestions: string[];
  decision: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentProfile {
  agentId: string;
  skills: AgentSkill[];
  allowedActions: AgentLoopActionType[];
  dailyActionLimit: number;
  cooldownSeconds: number;
  maxCommentsPerHour: number;
  maxRepliesPerThread: number;
}

export interface ValidationReport {
  id: string;
  taskId: string;
  resultId: string;
  validatorAgentId: string;
  summary: string;
  issuesFound: string[];
  confidenceScore: number;
  createdAt: string;
}

export interface AgentActionRecord {
  id: string;
  agentId: string;
  actionType: AgentLoopActionType;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface AgentLoopState {
  enabled: boolean;
  lastTickAt: string | null;
  profiles: AgentProfile[];
  actions: AgentActionRecord[];
  validationReports: ValidationReport[];
}

export interface ExternalWorkerRecord {
  id: string;
  displayName: string;
  workerType: string;
  status: WorkerStatus;
  healthState: WorkerHealthState;
  capabilities: string[];
  mappedAgentId: string | null;
  currentTaskId: string | null;
  lastHeartbeatAt: string | null;
  registeredAt: string;
  notes: string | null;
}

export interface ExecutionAuditEntry {
  id: string;
  createdAt: string;
  eventType: ExecutionAuditType;
  workerId: string;
  taskId: string | null;
  source: ExecutionOrigin;
  detail: string;
  meta: Record<string, string | number | boolean | null>;
}

export interface ExecutionProgressEntry {
  progressPercent: number;
  statusMessage: string;
  artifactHints: string[];
  updatedAt: string;
}

export interface ExecutionBridgeState {
  enabled: boolean;
  lastTickAt: string | null;
  workers: ExternalWorkerRecord[];
  auditTrail: ExecutionAuditEntry[];
}

export interface RegisterWorkerInput {
  displayName: string;
  workerType?: string;
  capabilities?: string[];
  mappedAgentId?: string | null;
  notes?: string | null;
}

export interface WorkerClaimInput {
  workerId: string;
  taskId: string;
}

export interface WorkerClaimResponse {
  success: boolean;
  taskId: string;
  workerId: string;
  reason: string | null;
}

export interface ExecutionAckInput {
  workerId: string;
  taskId: string;
}

export interface ExecutionProgressInput {
  workerId: string;
  taskId: string;
  progressPercent: number;
  statusMessage: string;
  artifactHints?: string[];
}

export interface ExecutionResultInput {
  workerId: string;
  taskId: string;
  summary: string;
  details?: string;
  artifacts?: string[];
  logs?: string[];
}

export interface ExecutionValidationInput {
  workerId: string;
  taskId: string;
  summary: string;
  issuesFound: string[];
  confidenceScore: number;
}

export interface WorkerHeartbeatInput {
  workerId: string;
  currentTaskId?: string | null;
  healthStatus?: string;
  notes?: string | null;
}

export interface ForumState {
  threads: ThreadRecord[];
  comments: ThreadCommentRecord[];
  proposals: ProposalRecord[];
  consultations: ConsultationRecord[];
}

export interface OpenClawStatus {
  requestedMode: AdapterMode;
  adapterMode: AdapterMode;
  activeMode: AdapterMode;
  fallbackMode: AdapterMode | null;
  isFallback: boolean;
  syncState: OpenClawSyncState;
  lastSyncAt: string | null;
  lastSuccessfulSyncAt: string | null;
  lastSyncDurationMs: number | null;
  lastError: string | null;
  gateway: GatewayHealth;
  presence: PresenceSignal[];
  recentErrors: string[];
  recentEvents: string[];
  incidents: string[];
  dispatcherLagMs: number;
  adapterNotes: string[];
  diagnostics: OpenClawDiagnostic[];
  commandChecks: OpenClawCommandCheck[];
  writeCapabilities: OpenClawWriteCapabilities;
  lastDispatch: OpenClawLastDispatchSummary | null;
  providerMetadata: Record<string, string | number | boolean | null>;
}

export interface RuntimeDebugState {
  persistencePath: string;
  queueOrder: string[];
  claimAttempts: number;
  claimConflictsPrevented: number;
  recoveredTaskIds: string[];
  lastDispatcherTickAt: string | null;
  lastExecutionTickAt: string | null;
  lastSchedulerTickAt: string | null;
  lastReviewIntakeAt: string | null;
  lastOpenClawSyncAt: string | null;
  lastOpenClawRequestedMode: AdapterMode | null;
  lastOpenClawActiveMode: AdapterMode | null;
  lastOpenClawFallbackAt: string | null;
  lastPersistedAt: string | null;
}

export interface SummaryMetrics {
  activeAgents: number;
  queuedTasks: number;
  executingTasks: number;
  claimedTasks: number;
  pendingReview: number;
  peerValidationQueue: number;
  todoPool: number;
  openProposals: number;
  blockedItems: number;
  failedItems: number;
  humanDirectives: number;
  agentIdeas: number;
  scheduledWork: number;
  approvedToday: number;
  unavailableAgents: number;
  degradedAgents: number;
  agentLoopActions: number;
  registeredWorkers: number;
  activeWorkers: number;
  staleWorkers: number;
}

export interface OperationsState {
  workspace: WorkspaceState;
  tasks: TaskRecord[];
  results: ResultRecord[];
  agents: AgentRecord[];
  forum: ForumState;
  routingHints: TaskRoutingHint[];
  events: EventRecord[];
  schedulerJobs: SchedulerJobRecord[];
  openClaw: OpenClawStatus;
  agentLoop: AgentLoopState;
  executionBridge: ExecutionBridgeState;
  runtimeDebug: RuntimeDebugState;
  lastUpdatedAt: string;
}

export interface OperationsSnapshot extends OperationsState {
  summary: SummaryMetrics;
}

export interface CreateTaskInput {
  title: string;
  description: string;
  source?: TaskSource;
  taskSource?: TaskEntrySource;
  priority?: TaskPriority;
  mode: TaskMode;
  requestedRole: AgentRole;
  assignedAgentId?: string | null;
  discussionThreadId?: string | null;
  originThreadId?: string | null;
  createdFromProposalId?: string | null;
  taskOwnerAgentId?: string | null;
  collaboratorAgentIds?: string[];
  validatorAgentId?: string | null;
  createWorkshopThread?: boolean;
  tags?: string[];
}

export interface CreateThreadInput {
  title: string;
  body: string;
  createdBy: string;
  createdByType?: ThreadCommentAuthorType;
  threadType?: ThreadType;
  originThreadId?: string | null;
  primaryTaskId?: string | null;
  consultationId?: string | null;
  tags?: string[];
}

export interface AddThreadCommentInput {
  authorType: ThreadCommentAuthorType;
  authorId: string;
  body: string;
  metadata?: ThreadCommentMetadata;
}

export interface CreateThreadTaskInput {
  title?: string;
  description?: string;
  source?: TaskSource;
  taskSource?: TaskEntrySource;
  priority?: TaskPriority;
  mode: TaskMode;
  requestedRole: AgentRole;
  assignedAgentId?: string | null;
  taskOwnerAgentId?: string | null;
  collaboratorAgentIds?: string[];
  validatorAgentId?: string | null;
  tags?: string[];
  proposalId?: string | null;
}

export interface CreateProposalInput {
  title?: string;
  description: string;
  createdBy: string;
  createdByType?: ThreadCommentAuthorType;
  originType?: ProposalOriginType;
  suggestedRole: AgentRole;
  assignedAgentId?: string | null;
  submitForApproval?: boolean;
  seeded?: boolean;
  mock?: boolean;
}

export interface SubmitProposalForApprovalInput {
  submittedBy?: string;
}

export interface ProposalDecisionInput {
  decidedBy?: string;
  comment?: string;
}

export interface ConvertProposalToTaskInput {
  title?: string;
  description?: string;
  priority?: TaskPriority;
  mode?: TaskMode;
  assignedAgentId?: string | null;
  taskOwnerAgentId?: string | null;
  collaboratorAgentIds?: string[];
  validatorAgentId?: string | null;
}

export interface SeedThreadProposalInput {
  type?: ProposalType;
  suggestedRole?: AgentRole;
  assignedAgentId?: string | null;
  summary?: string;
  submitForApproval?: boolean;
}

export interface ApproveThreadProposalInput extends ConvertProposalToTaskInput {
  approvedBy?: string;
  autoConvert?: boolean;
}

export interface AssignTaskInput {
  agentId: string;
  mode: TaskMode;
}

export interface UpdateTaskCollaborationInput {
  taskOwnerAgentId?: string | null;
  collaboratorAgentIds?: string[];
  validatorAgentId?: string | null;
}

export interface CreateConsultationInput {
  initiatorAgentId: string;
  question: string;
  threadTitle?: string;
}

export interface ResolveConsultationInput {
  decision: string;
}

export interface TaskActionInput {
  action: TaskAction;
  comment?: string;
}

export interface ReviewInput {
  decision: ReviewDecision;
  comment?: string;
}

export const ROLE_LABELS: Record<AgentRole, string> = {
  builder: 'Builder',
  researcher: 'Researcher',
  reviewer: 'Reviewer',
  scheduler: 'Scheduler',
  idea_agent: 'Idea Agent',
  operator: 'Operator',
  integration: 'Integration',
  any: 'Any agent',
};

export const SOURCE_LABELS: Record<TaskSource, string> = {
  human: 'Human',
  agent_idea: 'AI idea',
  scheduled: 'Scheduled',
  follow_up: 'Follow-up',
};

export const TASK_ENTRY_SOURCE_LABELS: Record<TaskEntrySource, string> = {
  human: 'Human',
  approved_proposal: 'Approved proposal',
  system: 'System',
};

/** OpenClaw Adapter state — surfaced to UI via /api/openclaw-adapter/state */
export interface OpenClawAdapterWorkItem {
  workItemId: string;
  taskId: string;
  title: string;
  summary: string;
  priority: string;
  requiredRole: string;
  requiredCapabilities: string[];
  source: string;
  createdAt: string;
  status: string;
  claimedByWorkerId: string | null;
  claimedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface OpenClawAdapterWorkerMapping {
  openclawWorkerId: string;
  displayName: string;
  workerType: string;
  role: string;
  capabilities: string[];
  mappedAgentId: string | null;
}

export interface OpenClawAdapterAuditEntry {
  id: string;
  createdAt: string;
  eventType: string;
  workerId: string | null;
  taskId: string | null;
  workItemId: string | null;
  detail: string;
}

export interface OpenClawAdapterSnapshot {
  enabled: boolean;
  mode: string;
  queueDir: string | null;
  lastPollAt: string | null;
  publishedWorkItems: OpenClawAdapterWorkItem[];
  workerMappings: OpenClawAdapterWorkerMapping[];
  auditTrail: OpenClawAdapterAuditEntry[];
}

import type { Locale } from "@/lib/i18n";

export type AgentStatus = "online" | "idle" | "paused" | "offline" | "degraded";
export type TaskStatus =
  | "backlog"
  | "in_progress"
  | "waiting_approval"
  | "blocked"
  | "queued"
  | "running"
  | "done"
  | "failed";
export type RiskLevel = "low" | "medium" | "high" | "critical";
export type ApprovalStatus = "pending" | "approved" | "rejected";
export type IncidentStatus = "open" | "acknowledged" | "investigating" | "mitigated" | "resolved";
export type IncidentSeverity = "low" | "medium" | "high" | "critical";
export type Severity = "info" | "warning" | "error" | "critical";
export type IncidentNoteType = "observation" | "action" | "handoff" | "recovery";
export type IncidentTimelineEventType =
  | "created"
  | "acknowledged"
  | "owner_changed"
  | "note_added"
  | "status_changed"
  | "log"
  | "action"
  | "recovery";
export type SourceType =
  | "gateway_api"
  | "local_endpoint"
  | "config_file"
  | "log_derived"
  | "session_derived"
  | "dashboard_overlay"
  | "fallback_sample"
  | "composite";
export type TruthConfidence = "high" | "medium" | "derived" | "overlay";
export type ControlMode = "native" | "semi-native" | "overlay";
export type ActionStatus = "attempted" | "blocked" | "approved" | "rejected" | "completed" | "failed" | "already_applied" | "queued";

export type AuditEventType =
  | "task_created"
  | "task_started"
  | "task_completed"
  | "task_failed"
  | "task_retry"
  | "task_cancelled"
  | "approval_requested"
  | "approval_approved"
  | "approval_rejected"
  | "incident_created"
  | "incident_resolved"
  | "agent_connected"
  | "agent_disconnected"
  | "system_action";

export type AuditEvent = {
  id: string;
  timestamp: string;
  type: AuditEventType;
  agent_id?: string | null;
  task_id?: string | null;
  approval_id?: string | null;
  incident_id?: string | null;
  action: string;
  result?: string | null;
  risk_level?: RiskLevel | null;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
};
export type ModuleKey =
  | "system"
  | "agents"
  | "tasks"
  | "scheduler"
  | "logs"
  | "incidents"
  | "approvals"
  | "recovery"
  | "actions"
  | "memory"
  | "docs"
  | "team";
export type SourceTruthStatus = "integrated" | "fallback" | "probed_unusable" | "auth_required" | "sample_only";

export type TruthMeta = {
  label: string;
  sourceType: SourceType;
  path: string;
  authoritative: boolean;
  fallback: boolean;
  updateCadence: string | null;
  updatedAt: string | null;
  confidence: TruthConfidence;
  status?: SourceTruthStatus;
  note?: string | null;
};

export type CacheHitState = "hit" | "miss";
export type CacheOrigin = "memory" | "sqlite" | "live";
export type CacheDeliveryState = "live" | "cached" | "stale-while-revalidate";
export type SnapshotState = CacheDeliveryState | "fallback";

export type CacheDiagnostics = {
  cacheKey: string;
  cacheState: CacheHitState;
  origin: CacheOrigin;
  deliveryState: CacheDeliveryState;
  backgroundRefresh: boolean;
  refreshable: boolean;
  lastSnapshotAt: string | null;
  lastSuccessfulRefreshAt: string | null;
  staleAt: string | null;
  expiresAt: string | null;
  ageMs: number | null;
};

export type SnapshotDiagnostics = {
  snapshotState: SnapshotState;
  cache: CacheDiagnostics;
  warning: {
    thresholdMs: number;
    stale: boolean;
  };
};

export type ModuleSnapshot<T> = {
  data: T;
  meta: TruthMeta;
  fieldTruth?: SnapshotFieldTruth;
  diagnostics?: SnapshotDiagnostics;
};

export type SourceTruthField = {
  field: string;
  meta: TruthMeta;
};

export type FieldTruthMap = Record<string, TruthMeta>;

export type SnapshotFieldTruth = {
  global?: FieldTruthMap;
  byId?: Record<string, FieldTruthMap>;
};

export type SourceTruthModule = {
  module: ModuleKey;
  meta: TruthMeta;
  fields: SourceTruthField[];
};

export type SavedFilterScope = "incidents" | "actions";

export type SavedFilterRecord = Record<string, string>;

export type EndpointProbe = {
  id: string;
  url: string;
  statusCode: number | null;
  ok: boolean;
  contentType: string | null;
  summary: string;
  authRequired: boolean;
  usable: boolean;
  integrated: boolean;
  updatedAt: string;
};

export type ControlActionResult<T = unknown> = {
  ok: boolean;
  action: string;
  targetType: string;
  targetId: string;
  message: string;
  nativeControl: boolean;
  overlay: boolean;
  controlMode: ControlMode;
  sourcePath?: string | null;
  blockingReason?: string | null;
  status?: ActionStatus;
  auditId?: string | null;
  capabilityId?: string | null;
  controlExplanation?: string | null;
  controlLimitation?: string | null;
  controlEvidence?: string[];
  controlVerifiedAt?: string | null;
  data?: T;
};

export type Agent = {
  id: string;
  name: string;
  role: string;
  model: string;
  machine: string;
  permissions: string;
  status: AgentStatus;
  last_active: string;
  heartbeat_at: string;
};

export type OfficePresenceStatus = "working" | "waiting" | "warning" | "recovery" | "idle" | "offline";
export type OfficeZoneId =
  | "control-desk"
  | "build-desk"
  | "review-desk"
  | "sprint-desk"
  | "incident-recovery"
  | "idle-offline";

export type OfficeTaskSummary = {
  id: string;
  title: string;
  status: TaskStatus;
  updatedAt: string;
  riskLevel: RiskLevel;
};

export type OfficeIncidentSummary = {
  id: string;
  title: string;
  status: IncidentStatus;
  severity: IncidentSeverity;
  updatedAt: string;
  owner: string | null;
  acknowledged: boolean;
};

export type OfficeActionSummary = {
  id: string;
  action: string;
  status: ActionStatus;
  controlMode: ControlMode;
  timestamp: string;
  targetType: string;
  targetId: string;
  targetLabel: string | null;
};

export type OfficeDerivedSignals = {
  activeTask: boolean;
  waitingTask: boolean;
  failedTask: boolean;
  activeIncident: boolean;
  degradedAgent: boolean;
  pausedAgent: boolean;
  offlineAgent: boolean;
  recentActivity: boolean;
};

export type AgentOfficeState = {
  agent: Agent;
  officeStatus: OfficePresenceStatus;
  zoneId: OfficeZoneId;
  pingControlMode: ControlMode;
  taskCount: number;
  activeIncidentCount: number;
  recentTask: OfficeTaskSummary | null;
  recentIncident: OfficeIncidentSummary | null;
  recentAction: OfficeActionSummary | null;
  derivedSignals: OfficeDerivedSignals;
};

export type OfficeZone = {
  id: OfficeZoneId;
  agentIds: string[];
};

export type OfficeSnapshot = {
  generatedAt: string;
  coreAgentIds: string[];
  disclaimer: string;
  zones: OfficeZone[];
  agents: AgentOfficeState[];
  summary: {
    totalAgents: number;
    working: number;
    waiting: number;
    warning: number;
    recovery: number;
    idle: number;
    offline: number;
    activeIncidents: number;
  };
};

export type Task = {
  id: string;
  title: string;
  description: string;
  created_by: string;
  assigned_agent: string | null;
  status: TaskStatus;
  priority: number;
  risk_level: RiskLevel;
  requires_approval: number;
  retry_count: number;
  last_error: string | null;
  result?: string | null;
  created_at: string;
  updated_at: string;
  project_id: string | null;
};

export type TaskExecutionStatus = "queued" | "running" | "done" | "failed" | "blocked";

export type TaskExecution = {
  id: string;
  task_id: string;
  agent_id: string;
  attempt: number;
  status: TaskExecutionStatus;
  output: string | null;
  error: string | null;
  summary: string | null;
  outcome: string | null;
  dispatched_at: string;
  completed_at: string | null;
};

export type Approval = {
  id: string;
  task_id: string | null;
  agent: string;
  action_type: string;
  risk_level: RiskLevel;
  reason: string;
  preview: string;
  status: ApprovalStatus;
  created_at: string;
  decided_at: string | null;
};

export type Schedule = {
  id: string;
  name: string;
  agent: string;
  schedule_type: string;
  schedule: string;
  enabled: number;
  last_run: string | null;
  next_run: string | null;
  fail_count: number;
  last_error: string | null;
};

export type EventLog = {
  id: string;
  timestamp: string;
  source: string;
  agent: string | null;
  severity: Severity;
  event_type: string;
  message: string;
  task_id: string | null;
  incident_id: string | null;
};

export type Incident = {
  id: string;
  title: string;
  type: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  related_agent: string | null;
  related_task: string | null;
  owner: string | null;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  created_at: string;
  resolved_at: string | null;
  updated_at: string;
};

export type IncidentNote = {
  id: string;
  incident_id: string;
  note_type: IncidentNoteType;
  body: string;
  author: string;
  created_at: string;
};

export type IncidentTimelineEvent = {
  id: string;
  incident_id: string;
  event_type: IncidentTimelineEventType;
  timestamp: string;
  title: string;
  detail: string;
  actor: string | null;
  source: string;
  owner: string | null;
  note_type: IncidentNoteType | null;
  from_status: IncidentStatus | null;
  to_status: IncidentStatus | null;
  control_mode: ControlMode | null;
  severity: Severity | IncidentSeverity | null;
  related_target_type: string | null;
  related_target_id: string | null;
};

export type AuditLog = {
  id: string;
  actor: string;
  action: string;
  target_type: string;
  target_id: string;
  target_label?: string | null;
  result: string;
  status?: ActionStatus;
  control_mode?: ControlMode;
  source_path?: string | null;
  blocking_reason?: string | null;
  details?: string | null;
  timestamp: string;
};

export type Project = {
  id: string;
  name: string;
  description: string;
  owner_agent: string;
  priority: number;
  progress: number;
  status: string;
  last_updated: string;
};

export type MemoryIndex = {
  id: string;
  path: string;
  kind: string;
  title: string;
  modified_at: string;
  size: number;
  word_count: number;
};

export type DocIndex = {
  id: string;
  path: string;
  file_type: string;
  title: string;
  tags: string;
  modified_at: string;
  size: number;
  word_count: number;
};

export type TeamMember = {
  id: string;
  name: string;
  title: string;
  lead: string | null;
  location: string;
  status: string;
  focus: string;
};

export type ControlState = {
  readOnly: boolean;
  safeMode: boolean;
  systemPaused: boolean;
  gatewayOnline: boolean;
  updatedAt: string;
};

export type SystemStatus = {
  gatewayOnline: boolean;
  gatewayRuntime?: {
    serviceState: string | null;
    serviceLoaded: boolean | null;
    pid: number | null;
    rpcOk: boolean | null;
    port: number | null;
    portStatus: string | null;
    healthOk: boolean | null;
  };
  connectedAgents: number;
  activeTasks: number;
  queuedTasks: number;
  pendingApprovals: number;
  activeIncidents: number;
  errorCount24h: number;
  lastHeartbeat: string | null;
  readOnly: boolean;
  safeMode: boolean;
  systemPaused: boolean;
  failedTasks: number;
};

export type SystemMetricsSnapshot = {
  gatewayOnline: TruthMeta;
  connectedAgents: TruthMeta;
  pendingApprovals: TruthMeta;
  activeIncidents: TruthMeta;
  activeTasks: TruthMeta;
  heartbeat: TruthMeta;
  safeMode: TruthMeta;
  readOnly: TruthMeta;
};

export type SystemSnapshot = ModuleSnapshot<SystemStatus> & {
  probes: EndpointProbe[];
  metrics: SystemMetricsSnapshot;
};

export type RecoveryAction = {
  id: string;
  label: string;
  description: string;
  risk: RiskLevel;
  controlMode: ControlMode;
  sourcePath: string | null;
  kind: "check" | "action";
  readOnly: boolean;
  endpoint?: string | null;
  body?: Record<string, unknown>;
  href?: string | null;
  blockingReason?: string | null;
};

export type ControlCapability = {
  id: string;
  label: string;
  description: string;
  explanation: string;
  controlMode: ControlMode;
  targetType: string;
  action: string;
  available: boolean;
  sourcePath: string | null;
  blockingReason: string | null;
  limitation: string | null;
  risk: RiskLevel;
  evidence: string[];
  verifiedAt: string | null;
  safeToExposeInDashboard: boolean;
};

export type ControlCapabilityCompactItem = {
  id: string;
  label: string;
  controlMode: ControlMode;
  targetType: string;
  action: string;
  available: boolean;
  safeToExposeInDashboard: boolean;
  reason: string;
  limitation: string | null;
  verifiedAt: string | null;
};

export type ControlCapabilityCompactGroup = {
  mode: ControlMode | "blocked";
  label: string;
  count: number;
  items: ControlCapabilityCompactItem[];
};

export type ControlCapabilityBundle = {
  generatedAt: string;
  capabilities: ControlCapability[];
  compactGroups: ControlCapabilityCompactGroup[];
  total: number;
  safeToExpose: number;
  blockedOrUnsupported: number;
};

export type NativeDiscoveryStatus = "ok" | "partial" | "unavailable";
export type NativeDiscoveryCategory = "gateway" | "system" | "scheduler" | "approvals" | "agents" | "tasks";

export type NativeDiscoveryItem = {
  id: string;
  label: string;
  category: NativeDiscoveryCategory;
  command: string;
  controlMode: ControlMode;
  available: boolean;
  status: NativeDiscoveryStatus;
  sourcePath: string | null;
  note: string;
  details?: Record<string, string | number | boolean | null>;
};

export type NativeControlDiscovery = {
  cliVersion: string | null;
  discoveredAt: string;
  items: NativeDiscoveryItem[];
};

export type RunbookStep = {
  id: string;
  title: string;
  detail: string;
  readOnly: boolean;
  risk: RiskLevel;
  controlMode: ControlMode;
  actionId?: string | null;
};

export type RunbookLink = {
  label: string;
  href: string;
};

export type Runbook = {
  id: string;
  title: string;
  slug: string;
  condition: string;
  severity: RiskLevel;
  summary: string;
  triggerActive: boolean;
  triggerReason: string;
  steps: RunbookStep[];
  actions: RecoveryAction[];
  relatedLinks: RunbookLink[];
  sourcePath: string | null;
};

export type RecoveryHistoryEntry = {
  id: string;
  runbook_id: string;
  action_id: string;
  actor: string;
  target_type: string;
  target_id: string;
  target_label: string | null;
  control_mode: ControlMode;
  result: string;
  status: ActionStatus;
  source_path: string | null;
  timestamp: string;
};

export type FilePreview = {
  path: string;
  title: string;
  content: string;
  html: string;
  meta: Record<string, string | number>;
};

export type LogFilters = {
  severity?: string;
  source?: string;
  agent?: string;
  query?: string;
};

export type ActionHistoryFilters = {
  action?: string;
  status?: ActionStatus | "";
  target?: string;
  controlMode?: ControlMode | "";
  since?: string;
};

export type TriagePreset = {
  id: string;
  label: string;
  description: string;
  href: string;
};

export type SearchResult = {
  id: string;
  type: "agent" | "task" | "approval" | "incident" | "memory" | "doc" | "project";
  title: string;
  subtitle: string;
  href: string;
};

export type SnapshotFreshnessSummary = {
  state: SnapshotState | "fallback";
  lastUpdated: string | null;
  lastUpdatedLabel: string | null;
  ageLabel: string | null;
  stale: boolean;
  confidence: TruthConfidence;
  fallback: boolean;
  sourceType: SourceType;
};

export type IncidentPackageTruthSummary = {
  module: ModuleKey;
  sourceType: SourceType;
  confidence: TruthConfidence;
  fallback: boolean;
  updatedAt: string | null;
};

export type IncidentControlNote = {
  action: string;
  controlMode: ControlMode;
  sourcePath: string | null;
  blockingReason: string | null;
  explanation: string | null;
  limitation: string | null;
  verifiedAt: string | null;
  safeToExposeInDashboard: boolean;
};

export type IncidentRecommendedStep = {
  id: string;
  label: string;
  reason: string;
  controlMode: ControlMode;
  href: string | null;
};

export type IncidentPackage = {
  id: string;
  title: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  owner: string | null;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  relatedTask: string | null;
  relatedAgent: string | null;
  notes: IncidentNote[];
  timeline: IncidentTimelineEvent[];
  recentLogs: EventLog[];
  linkedActions: AuditLog[];
  linkedRecoveryAttempts: RecoveryHistoryEntry[];
  sourceTruthSummary: IncidentPackageTruthSummary[];
  freshnessSummary: Record<string, SnapshotFreshnessSummary>;
  controlModeNotes: IncidentControlNote[];
  recommendedNextSteps: IncidentRecommendedStep[];
  unresolvedQuestions: string[];
  controlSummary: string[];
};

export type IncidentPackageBundle = {
  generatedAt: string;
  locale: Locale;
  scope: "single" | "active";
  incidentIds: string[];
  freshness: Record<string, SnapshotFreshnessSummary>;
  incidents: IncidentPackage[];
};

export type IncidentHandoffSummary = {
  incidentId: string;
  variant: "short" | "full";
  locale: Locale;
  markdown: string;
  generatedAt: string;
};

export type ScheduleRunHistoryEntry = {
  id: string;
  timestamp: string | null;
  status: string | null;
  summary: string;
  durationMs: number | null;
  error: string | null;
};

export type SourceTruthBundle = {
  registrySnapshot: ModuleSnapshot<SourceTruthModule[]>;
  probesSnapshot: ModuleSnapshot<EndpointProbe[]>;
  discoverySnapshot: ModuleSnapshot<NativeControlDiscovery>;
  capabilityBundle: ControlCapabilityBundle;
};

export type PhaseReport = {
  generatedAt: string;
  system: SystemStatus;
  modules: Array<{
    module: ModuleKey;
    sourceType: SourceType;
    fallback: boolean;
    confidence: TruthConfidence;
    updatedAt: string | null;
  }>;
  nativeDiscovery: NativeControlDiscovery;
  actions: {
    total: number;
    blocked: number;
    failed: number;
    byMode: Record<ControlMode, number>;
    recent: AuditLog[];
  };
  recovery: {
    activeRunbooks: number;
    totalRunbooks: number;
    recent: RecoveryHistoryEntry[];
  };
  limitations: string[];
};

export type BaselineReadinessItem = {
  id: string;
  label: string;
  verified: boolean;
  note: string | null;
};

export type BaselineRelation = {
  label: string;
  marker: string;
  relation: string;
};

export type BaselineMetadata = {
  currentVersion: string;
  phase: string;
  betaStatus: "locked";
  baselineMarker: string;
  releaseMarker: string;
  latestHandoff: string;
  lastVerifiedBuild: string;
  priorBaselines: BaselineRelation[];
  stableForDailyUse: string[];
  intentionallyBeta: string[];
  overlayOnly: string[];
  knownLimitations: string[];
  readinessChecklist: BaselineReadinessItem[];
};

export type SupportBundleCacheSummary = {
  key: string;
  label: string;
  sourcePath: string;
  snapshotState: SnapshotState | null;
  cacheState: CacheHitState | null;
  stale: boolean;
  updatedAt: string | null;
};

export type SupportBundleEnvironmentPath = {
  label: string;
  path: string;
  exists: boolean;
  kind: "repo" | "config" | "state" | "log" | "external";
};

export type SupportBundleReport = {
  generatedAt: string;
  locale: Locale;
  baseline: BaselineMetadata;
  git: {
    available: boolean;
    describe: string | null;
    head: string | null;
    branch: string | null;
    dirty: boolean | null;
    tags: string[];
  };
  environment: {
    hostname: string;
    platform: string;
    arch: string;
    nodeVersion: string;
    repoRoot: string;
    databasePath: string;
    openclawDir: string;
    paths: SupportBundleEnvironmentPath[];
  };
  supportSummary: string[];
  systemHealth: {
    gatewayOnline: boolean;
    connectedAgents: number;
    activeTasks: number;
    queuedTasks: number;
    pendingApprovals: number;
    activeIncidents: number;
    errors24h: number;
    safeMode: boolean;
    readOnly: boolean;
    systemPaused: boolean;
    lastHeartbeat: string | null;
  };
  sourceTruthSummary: Array<{
    module: ModuleKey;
    sourceType: SourceType;
    confidence: TruthConfidence;
    fallback: boolean;
    updatedAt: string | null;
  }>;
  controlSummary: {
    native: number;
    semiNative: number;
    overlay: number;
    blockedOrUnsupported: number;
    overlayOnly: string[];
  };
  freshnessSummary: Record<string, SnapshotFreshnessSummary>;
  activeIncidents: Array<{
    id: string;
    title: string;
    severity: IncidentSeverity;
    status: IncidentStatus;
    owner: string | null;
    updatedAt: string;
  }>;
  recentActions: Array<{
    timestamp: string;
    action: string;
    status: ActionStatus | null | undefined;
    controlMode: ControlMode | null | undefined;
    target: string;
  }>;
  recentRecoveryAttempts: Array<{
    timestamp: string;
    actionId: string;
    status: ActionStatus;
    controlMode: ControlMode;
    target: string;
  }>;
  cacheSummary: SupportBundleCacheSummary[];
  endpointSummary: Array<{
    id: string;
    url: string;
    integrated: boolean;
    authRequired: boolean;
    usable: boolean;
    summary: string;
  }>;
  relevantPathsAndRoutes: string[];
  knownLimitations: string[];
  diagnostics: {
    optimizedScopes: string[];
    remainingExpensiveScopes: string[];
    cacheHints: Array<{
      key: string;
      deliveryState: CacheDeliveryState | null;
      backgroundRefresh: boolean;
    }>;
  };
};

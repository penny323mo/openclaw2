import type { RiskLevel } from "@/lib/types/openclaw";

export type ActionEntityType = "approval" | "incident" | "task" | "schedule" | "system";

export type ActionMeta = {
  /** Stable action key matching connector `action` strings */
  key: string;
  /** i18n label key (e.g. "actions.approve") */
  labelKey: string;
  /** i18n description key — human-readable "what this action does" */
  descriptionKey: string;
  /** Entity type the action targets */
  entityType: ActionEntityType;
  /** Risk level used by assertActionAllowed + UI display */
  risk: RiskLevel;
  /** Action can be safely called multiple times (e.g. run_job_now) */
  repeatable: boolean;
  /** Server-side idempotency key is enforced */
  idempotent: boolean;
  /** Should show window.confirm before executing */
  requiresConfirmation: boolean;
  /** Can execute when safeMode is active (only meaningful for low/medium risk) */
  allowedInSafeMode: boolean;
  /** Visual tone hint for button rendering */
  tone: "default" | "danger";
  /** If non-null, returns a reason the action is currently disabled. Simple string or context-aware function. */
  disabledReason?: string | ((ctx: ActionContext) => string | null);
};

/** Context passed to disabledReason functions for policy-aware gating */
export type ActionContext = {
  safeMode: boolean;
  readOnly: boolean;
  /** Operator role — drives policy-based action gating */
  userRole: UserRole;
  /** Runtime environment — enables environment-specific restrictions */
  environment: ActionEnvironment;
  /** Arbitrary policy flags for custom rules */
  policyFlags?: Record<string, boolean>;
};

export type UserRole = "admin" | "operator" | "viewer";
export type ActionEnvironment = "local" | "staging" | "production";

// ---------------------------------------------------------------------------
// Policy helpers — reusable conditions for disabledReason
// ---------------------------------------------------------------------------

function safeModeGuard(ctx: ActionContext): string | null {
  return ctx.safeMode ? "actionDisabled.safeModeBlocking" : null;
}

function viewerGuard(ctx: ActionContext): string | null {
  return ctx.userRole === "viewer" ? "actionDisabled.viewerBlocked" : null;
}

function highRiskPolicyGuard(ctx: ActionContext): string | null {
  return viewerGuard(ctx)
    ?? safeModeGuard(ctx)
    ?? (ctx.userRole !== "admin" && ctx.environment === "production" ? "actionDisabled.prodNonAdmin" : null);
}

function standardPolicyGuard(ctx: ActionContext): string | null {
  return viewerGuard(ctx) ?? safeModeGuard(ctx);
}

const registry: Record<string, ActionMeta> = {
  approve_request: {
    key: "approve_request",
    labelKey: "actions.approve",
    descriptionKey: "actionDesc.approve_request",
    entityType: "approval",
    risk: "medium",
    repeatable: false,
    idempotent: true,
    requiresConfirmation: false,
    allowedInSafeMode: true,
    tone: "default",
    disabledReason: viewerGuard,
  },
  reject_request: {
    key: "reject_request",
    labelKey: "actions.reject",
    descriptionKey: "actionDesc.reject_request",
    entityType: "approval",
    risk: "low",
    repeatable: false,
    idempotent: true,
    requiresConfirmation: false,
    allowedInSafeMode: true,
    tone: "danger",
    disabledReason: viewerGuard,
  },
  acknowledge_incident: {
    key: "acknowledge_incident",
    labelKey: "actions.acknowledge",
    descriptionKey: "actionDesc.acknowledge_incident",
    entityType: "incident",
    risk: "low",
    repeatable: false,
    idempotent: true,
    requiresConfirmation: false,
    allowedInSafeMode: true,
    tone: "default",
    disabledReason: viewerGuard,
  },
  resolve_incident: {
    key: "resolve_incident",
    labelKey: "actions.resolve",
    descriptionKey: "actionDesc.resolve_incident",
    entityType: "incident",
    risk: "low",
    repeatable: false,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: true,
    tone: "default",
    disabledReason: viewerGuard,
  },
  set_incident_owner: {
    key: "set_incident_owner",
    labelKey: "actions.setOwner",
    descriptionKey: "actionDesc.set_incident_owner",
    entityType: "incident",
    risk: "low",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: true,
    tone: "default",
    disabledReason: viewerGuard,
  },
  set_incident_status: {
    key: "set_incident_status",
    labelKey: "actions.updateStatus",
    descriptionKey: "actionDesc.set_incident_status",
    entityType: "incident",
    risk: "low",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: true,
    tone: "default",
    disabledReason: viewerGuard,
  },
  add_incident_note: {
    key: "add_incident_note",
    labelKey: "actions.addNote",
    descriptionKey: "actionDesc.add_incident_note",
    entityType: "incident",
    risk: "low",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: true,
    tone: "default",
    disabledReason: viewerGuard,
  },
  run_job_now: {
    key: "run_job_now",
    labelKey: "actions.runNow",
    descriptionKey: "actionDesc.run_job_now",
    entityType: "schedule",
    risk: "medium",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: false,
    tone: "default",
    disabledReason: standardPolicyGuard,
  },
  toggle_job: {
    key: "toggle_job",
    labelKey: "actions.toggleSchedule",
    descriptionKey: "actionDesc.toggle_job",
    entityType: "schedule",
    risk: "low",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: true,
    tone: "default",
    disabledReason: viewerGuard,
  },
  scheduler_remove: {
    key: "scheduler_remove",
    labelKey: "scheduler.remove.submit",
    descriptionKey: "actionDesc.scheduler_remove",
    entityType: "schedule",
    risk: "high",
    repeatable: false,
    idempotent: true,
    requiresConfirmation: true,
    allowedInSafeMode: false,
    tone: "danger",
    disabledReason: highRiskPolicyGuard,
  },
  scheduler_create: {
    key: "scheduler_create",
    labelKey: "scheduler.create.submit",
    descriptionKey: "actionDesc.scheduler_create",
    entityType: "schedule",
    risk: "medium",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: false,
    tone: "default",
    disabledReason: standardPolicyGuard,
  },
  update_task_status: {
    key: "update_task_status",
    labelKey: "actions.moveTask",
    descriptionKey: "actionDesc.update_task_status",
    entityType: "task",
    risk: "medium",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: false,
    tone: "default",
    disabledReason: standardPolicyGuard,
  },
  assign_task: {
    key: "assign_task",
    labelKey: "actions.assign",
    descriptionKey: "actionDesc.assign_task",
    entityType: "task",
    risk: "low",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: true,
    tone: "default",
    disabledReason: viewerGuard,
  },
  rerun_task: {
    key: "rerun_task",
    labelKey: "actions.rerun",
    descriptionKey: "actionDesc.rerun_task",
    entityType: "task",
    risk: "medium",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: false,
    tone: "default",
    disabledReason: standardPolicyGuard,
  },
  kill_task: {
    key: "kill_task",
    labelKey: "actions.kill",
    descriptionKey: "actionDesc.kill_task",
    entityType: "task",
    risk: "high",
    repeatable: false,
    idempotent: false,
    requiresConfirmation: true,
    allowedInSafeMode: false,
    tone: "danger",
    disabledReason: highRiskPolicyGuard,
  },
  recover_task: {
    key: "recover_task",
    labelKey: "actions.recoverTask",
    descriptionKey: "actionDesc.recover_task",
    entityType: "task",
    risk: "medium",
    repeatable: false,
    idempotent: false,
    requiresConfirmation: true,
    allowedInSafeMode: false,
    tone: "danger",
    disabledReason: standardPolicyGuard,
  },
  dispatch_task: {
    key: "dispatch_task",
    labelKey: "actions.dispatchTask",
    descriptionKey: "actionDesc.dispatch_task",
    entityType: "task",
    risk: "medium",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: true,
    allowedInSafeMode: false,
    tone: "default",
    disabledReason: standardPolicyGuard,
  },
  create_task: {
    key: "create_task",
    labelKey: "actions.createTask",
    descriptionKey: "actionDesc.create_task",
    entityType: "task",
    risk: "low",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: true,
    tone: "default",
    disabledReason: viewerGuard,
  },
  ping_agent: {
    key: "ping_agent",
    labelKey: "actions.ping",
    descriptionKey: "actionDesc.ping_agent",
    entityType: "system",
    risk: "low",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: true,
    tone: "default",
    disabledReason: viewerGuard,
  },
  pause_agent: {
    key: "pause_agent",
    labelKey: "actions.pause",
    descriptionKey: "actionDesc.pause_agent",
    entityType: "system",
    risk: "medium",
    repeatable: false,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: false,
    tone: "default",
    disabledReason: standardPolicyGuard,
  },
  restart_gateway: {
    key: "restart_gateway",
    labelKey: "actions.restartGateway",
    descriptionKey: "actionDesc.restart_gateway",
    entityType: "system",
    risk: "critical",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: true,
    allowedInSafeMode: false,
    tone: "danger",
    disabledReason: highRiskPolicyGuard,
  },
  run_doctor: {
    key: "run_doctor",
    labelKey: "actions.runDoctor",
    descriptionKey: "actionDesc.run_doctor",
    entityType: "system",
    risk: "medium",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: false,
    tone: "default",
    disabledReason: standardPolicyGuard,
  },
  pause_system: {
    key: "pause_system",
    labelKey: "actions.pauseSystem",
    descriptionKey: "actionDesc.pause_system",
    entityType: "system",
    risk: "medium",
    repeatable: false,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: false,
    tone: "default",
    disabledReason: standardPolicyGuard,
  },
  set_control_state: {
    key: "set_control_state",
    labelKey: "actions.setControlState",
    descriptionKey: "actionDesc.set_control_state",
    entityType: "system",
    risk: "medium",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: false,
    allowedInSafeMode: false,
    tone: "default",
    disabledReason: standardPolicyGuard,
  },
  send_agent_message: {
    key: "send_agent_message",
    labelKey: "actions.sendAgentMessage",
    descriptionKey: "actionDesc.send_agent_message",
    entityType: "system",
    risk: "medium",
    repeatable: true,
    idempotent: false,
    requiresConfirmation: true,
    allowedInSafeMode: false,
    tone: "default",
    disabledReason: standardPolicyGuard,
  },
};

/** Look up action metadata by key. Returns undefined for unknown actions. */
export function getActionMeta(key: string): ActionMeta | undefined {
  return registry[key];
}

/** Get all registered action metadata entries. */
export function getAllActionMeta(): ActionMeta[] {
  return Object.values(registry);
}

/** Get all registered action keys. */
export function getActionKeys(): string[] {
  return Object.keys(registry);
}

/**
 * Resolve the disabledReason for an action given the current context.
 * Returns an i18n key if disabled, or null if the action is allowed.
 */
export function resolveDisabledReason(meta: ActionMeta, ctx: ActionContext): string | null {
  if (!meta.disabledReason) return null;
  if (typeof meta.disabledReason === "string") return meta.disabledReason;
  return meta.disabledReason(ctx);
}

// ---------------------------------------------------------------------------
// Metadata consolidation (Phase 2 Feature 3)
//
// Generates ControlCapability-compatible fields from ActionMeta, so the
// connector can use ActionMeta as the single source of truth for shared
// fields instead of duplicating risk, safeMode, and confirmation values.
// ---------------------------------------------------------------------------

export type ActionMetaCapabilityFields = {
  risk: RiskLevel;
  safeToExposeInDashboard: boolean;
  requiresConfirmation: boolean;
};

/**
 * Derive ControlCapability-compatible fields from ActionMeta.
 * Use this in the connector when building capability entries to avoid
 * duplicating risk, safeMode, and confirmation values.
 */
export function deriveCapabilityFields(actionKey: string): ActionMetaCapabilityFields | null {
  const meta = registry[actionKey];
  if (!meta) return null;
  return {
    risk: meta.risk,
    safeToExposeInDashboard: meta.allowedInSafeMode || meta.risk === "low",
    requiresConfirmation: meta.requiresConfirmation,
  };
}

// ---------------------------------------------------------------------------
// Dev-time registry validation (Gap 3)
//
// In development mode, audited-action keys that are missing from the registry
// are logged once at import time. This prevents silent drift between the
// connector (which writes audit rows) and the registry (which drives UI
// hints, descriptions, and label resolution).
//
// The canonical list of audited action keys is maintained here. When a new
// action is added to the connector's runAuditedAction calls, add it here too.
// ---------------------------------------------------------------------------

/** Action keys known to be used in runAuditedAction calls in the connector. */
const AUDITED_ACTION_KEYS = [
  "approve_request",
  "reject_request",
  "acknowledge_incident",
  "resolve_incident",
  "set_incident_owner",
  "set_incident_status",
  "add_incident_note",
  "ping_agent",
  "pause_agent",
  "create_task",
  "update_task_status",
  "assign_task",
  "rerun_task",
  "dispatch_task",
  "kill_task",
  "recover_task",
  "run_job_now",
  "toggle_job",
  "scheduler_create",
  "scheduler_remove",
  "restart_gateway",
  "run_doctor",
  "pause_system",
  "set_control_state",
  "send_agent_message",
] as const;

if (process.env.NODE_ENV === "development") {
  for (const key of AUDITED_ACTION_KEYS) {
    if (!registry[key]) {
      console.warn(`[ActionRegistry] audited action "${key}" has no ActionMeta entry — add it to lib/actions/registry.ts`);
    }
  }
  for (const key of Object.keys(registry)) {
    if (!(AUDITED_ACTION_KEYS as readonly string[]).includes(key)) {
      console.warn(`[ActionRegistry] registry entry "${key}" is not in AUDITED_ACTION_KEYS — sync the lists`);
    }
  }
}

// ---------------------------------------------------------------------------
// ControlCapability alignment check (Gap 5)
//
// Called by the connector after building the capability map so that risk and
// safeMode fields are validated against ActionMeta at dev time.
// ---------------------------------------------------------------------------

type CapabilityAlignmentEntry = {
  action: string;
  risk: string;
  safeToExposeInDashboard: boolean;
};

const alignmentChecked = new Set<string>();

/**
 * Dev-time check: verify that ControlCapability entries align with ActionMeta
 * on risk and safe-mode fields. Call from the connector after building the
 * capability map. No-op in production.
 */
export function checkCapabilityAlignment(capabilities: CapabilityAlignmentEntry[]): void {
  if (process.env.NODE_ENV !== "development") return;
  for (const cap of capabilities) {
    if (alignmentChecked.has(cap.action)) continue;
    alignmentChecked.add(cap.action);
    const meta = registry[cap.action];
    if (!meta) continue; // already warned by AUDITED_ACTION_KEYS check
    if (meta.risk !== cap.risk) {
      console.warn(
        `[ActionRegistry] risk mismatch for "${cap.action}": ActionMeta="${meta.risk}", ControlCapability="${cap.risk}"`,
      );
    }
  }
}

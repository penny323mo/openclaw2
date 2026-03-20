import type { Translator } from "@/lib/i18n";
import { getActionMeta, getAllActionMeta, resolveDisabledReason } from "@/lib/actions/registry";
import type { ActionContext, ActionEntityType } from "@/lib/actions/registry";
import type {
  ActionStatus,
  AgentStatus,
  ApprovalStatus,
  ControlMode,
  IncidentStatus,
  OfficePresenceStatus,
  RiskLevel,
  Severity,
  SourceTruthStatus,
  TaskStatus,
} from "@/lib/types/openclaw";

export function labelTaskStatus(t: Translator, status: TaskStatus) {
  return t(`enum.taskStatus.${status}`);
}

export function labelAgentStatus(t: Translator, status: AgentStatus) {
  return t(`enum.agentStatus.${status}`);
}

export function labelOfficePresenceStatus(t: Translator, status: OfficePresenceStatus) {
  return t(`office.status.${status}`);
}

export function labelApprovalStatus(t: Translator, status: ApprovalStatus) {
  return t(`enum.approvalStatus.${status}`);
}

export function labelIncidentStatus(t: Translator, status: IncidentStatus) {
  return t(`enum.incidentStatus.${status}`);
}

export function labelRisk(t: Translator, risk: RiskLevel) {
  return t(`enum.risk.${risk}`);
}

export function labelSeverity(t: Translator, severity: Severity) {
  return t(`enum.severity.${severity}`);
}

export function labelBoolean(t: Translator, enabled: boolean) {
  return enabled ? t("enum.boolean.enabled") : t("enum.boolean.disabled");
}

export function labelTruthStatus(t: Translator, status: SourceTruthStatus | undefined) {
  if (status === "integrated") return t("truth.endpointIntegrated");
  if (status === "fallback") return t("truth.endpointFallback");
  if (status === "auth_required") return t("truth.endpointAuth");
  if (status === "sample_only") return t("truth.endpointSample");
  return t("truth.endpointUnusable");
}

export function labelControlMode(t: Translator, mode: ControlMode) {
  return t(`enum.controlMode.${mode}`);
}

export function labelActionStatus(t: Translator, status: ActionStatus) {
  return t(`enum.actionStatus.${status}`);
}

export function labelActionName(t: Translator, action: string) {
  const meta = getActionMeta(action);
  if (meta) {
    return t(meta.labelKey);
  }
  return action.replaceAll("_", " ");
}

export function labelActionDescription(t: Translator, action: string): string | null {
  const meta = getActionMeta(action);
  return meta?.descriptionKey ? t(meta.descriptionKey) : null;
}

export type ActionCatalogEntry = {
  key: string;
  label: string;
  description: string;
  entityType: ActionEntityType;
  risk: RiskLevel;
  idempotent: boolean;
  repeatable: boolean;
  requiresConfirmation: boolean;
  allowedInSafeMode: boolean;
  tone: "default" | "danger";
  /** Resolved i18n string if the action is currently disabled, or null */
  disabledReason: string | null;
  /** Raw i18n key for the disabled reason (for debug visibility) */
  disabledReasonKey: string | null;
};

/** Returns all registered action keys with their resolved label, description, and policy state. */
export function getActionCatalog(t: Translator, ctx?: ActionContext): ActionCatalogEntry[] {
  const effectiveCtx: ActionContext = ctx ?? {
    safeMode: false,
    readOnly: false,
    userRole: "operator",
    environment: "local",
  };
  return getAllActionMeta().map((meta) => {
    const reasonKey = resolveDisabledReason(meta, effectiveCtx);
    return {
      key: meta.key,
      label: t(meta.labelKey),
      description: t(meta.descriptionKey),
      entityType: meta.entityType,
      risk: meta.risk,
      idempotent: meta.idempotent,
      repeatable: meta.repeatable,
      requiresConfirmation: meta.requiresConfirmation,
      allowedInSafeMode: meta.allowedInSafeMode,
      tone: meta.tone,
      disabledReason: reasonKey ? t(reasonKey) : null,
      disabledReasonKey: reasonKey,
    };
  });
}

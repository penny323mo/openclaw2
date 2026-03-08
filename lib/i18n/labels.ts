import type { Translator } from "@/lib/i18n";
import type {
  ActionStatus,
  AgentStatus,
  ApprovalStatus,
  ControlMode,
  IncidentStatus,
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
  const map: Record<string, string> = {
    ping_agent: "actions.ping",
    pause_agent: "actions.pause",
    run_doctor: "actions.runDoctor",
    restart_gateway: "actions.restartGateway",
    rerun_task: "actions.rerun",
    kill_task: "actions.kill",
    approve_request: "actions.approve",
    reject_request: "actions.reject",
    run_job_now: "actions.runNow",
    toggle_job: "actions.toggleSchedule",
    pause_system: "actions.pauseSystem",
    resolve_incident: "actions.resolve",
    acknowledge_incident: "actions.acknowledge",
    set_incident_owner: "actions.setOwner",
    add_incident_note: "actions.addNote",
    set_incident_status: "actions.updateStatus",
    assign_task: "actions.assign",
    update_task_status: "actions.moveTask",
    create_task: "actions.createTask",
    set_control_state: "actions.setControlState",
  };
  return map[action] ? t(map[action]) : action.replaceAll("_", " ");
}

"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { Badge } from "@/components/shared/badge";
import { useI18n } from "@/components/i18n/language-provider";
import { useSelection, type SelectedItem } from "@/components/dashboard/selection-provider";
import type {
  Agent,
  Approval,
  EventLog,
  Incident,
  Schedule,
  Task,
} from "@/lib/types/openclaw";

type InspectorData =
  | { type: "task"; data: Task }
  | { type: "agent"; data: Agent }
  | { type: "incident"; data: Incident }
  | { type: "approval"; data: Approval }
  // "event" arm is unreachable: no /api/events/{id} detail endpoint exists.
  // Event selections bail out in useInspectorData (endpoint undefined → early return → null).
  // Kept in the union to satisfy the SelectableItemType cast on line 60.
  | { type: "event"; data: EventLog }
  | { type: "schedule"; data: Schedule }
  | null;

function useInspectorData(selected: SelectedItem | null): { loading: boolean; result: InspectorData } {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<InspectorData>(null);

  useEffect(() => {
    if (!selected) {
      setResult(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    const endpointMap: Record<string, string> = {
      task: `/api/tasks/${selected.id}`,
      agent: `/api/agents/${selected.id}`,
      incident: `/api/incidents/${selected.id}`,
      approval: `/api/approvals/${selected.id}`,
      schedule: `/api/schedules/${selected.id}`,
      // "event" is intentionally absent — no per-event detail API route exists.
      // Selecting an event item results in a null inspector (handled by the !endpoint guard below).
    };

    const endpoint = endpointMap[selected.type];
    if (!endpoint) {
      setLoading(false);
      return;
    }

    fetch(endpoint, { signal: controller.signal, cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Not found");
        return response.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult({ type: selected.type, data } as InspectorData);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setResult(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [selected?.type, selected?.id]);

  return { loading, result };
}

function InspectorField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-3">
      <span className="w-32 shrink-0 text-xs uppercase tracking-[0.18em] text-muted">{label}</span>
      <span className="min-w-0 text-sm text-soft">{children}</span>
    </div>
  );
}

function TaskInspector({ data }: { data: Task }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-x-8 gap-y-2 lg:grid-cols-2">
      <InspectorField label={t("label.taskTitle")}>{data.title}</InspectorField>
      <InspectorField label={t("label.status")}>
        <Badge tone={data.status === "failed" ? "danger" : data.status === "done" ? "success" : "info"}>
          {t(`enum.taskStatus.${data.status}`)}
        </Badge>
      </InspectorField>
      <InspectorField label={t("label.priority")}>{`P${data.priority}`}</InspectorField>
      <InspectorField label={t("label.risk")}>{t(`enum.risk.${data.risk_level}`)}</InspectorField>
      <InspectorField label={t("label.agent")}>{data.assigned_agent ?? t("common.unassigned")}</InspectorField>
      <InspectorField label={t("label.created")}>{new Date(data.created_at).toLocaleString()}</InspectorField>
      {data.description ? (
        <div className="lg:col-span-2">
          <InspectorField label={t("label.description")}>{data.description}</InspectorField>
        </div>
      ) : null}
      {data.last_error ? (
        <div className="lg:col-span-2">
          <InspectorField label={t("label.recentErrors")}>
            <span className="text-danger">{data.last_error}</span>
          </InspectorField>
        </div>
      ) : null}
    </div>
  );
}

function AgentInspector({ data }: { data: Agent }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-x-8 gap-y-2 lg:grid-cols-2">
      <InspectorField label={t("label.name")}>{data.name}</InspectorField>
      <InspectorField label={t("label.status")}>
        <Badge tone={data.status === "online" ? "success" : data.status === "offline" ? "danger" : "warning"}>
          {t(`enum.agentStatus.${data.status}`)}
        </Badge>
      </InspectorField>
      <InspectorField label={t("label.role")}>{data.role}</InspectorField>
      <InspectorField label={t("label.model")}>{data.model}</InspectorField>
      <InspectorField label={t("label.machine")}>{data.machine}</InspectorField>
      <InspectorField label={t("label.permissions")}>{data.permissions}</InspectorField>
      <InspectorField label={t("label.lastActive")}>{new Date(data.last_active).toLocaleString()}</InspectorField>
    </div>
  );
}

function IncidentInspector({ data }: { data: Incident }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-x-8 gap-y-2 lg:grid-cols-2">
      <InspectorField label={t("label.name")}>{data.title}</InspectorField>
      <InspectorField label={t("label.status")}>
        <Badge tone={data.status === "resolved" ? "success" : data.status === "open" ? "danger" : "warning"}>
          {t(`enum.incidentStatus.${data.status}`)}
        </Badge>
      </InspectorField>
      <InspectorField label={t("label.severity")}>{data.severity}</InspectorField>
      <InspectorField label={t("label.type")}>{data.type}</InspectorField>
      <InspectorField label={t("label.owner")}>{data.owner ?? t("common.unassigned")}</InspectorField>
      <InspectorField label={t("label.acknowledged")}>{data.acknowledged_at ? t("enum.yes") : t("enum.no")}</InspectorField>
      <InspectorField label={t("label.created")}>{new Date(data.created_at).toLocaleString()}</InspectorField>
      {data.related_agent ? <InspectorField label={t("label.agent")}>{data.related_agent}</InspectorField> : null}
    </div>
  );
}

function ApprovalInspector({ data }: { data: Approval }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-x-8 gap-y-2 lg:grid-cols-2">
      <InspectorField label={t("label.action")}>{data.action_type}</InspectorField>
      <InspectorField label={t("label.status")}>
        <Badge tone={data.status === "approved" ? "success" : data.status === "rejected" ? "danger" : "warning"}>
          {t(`enum.approvalStatus.${data.status}`)}
        </Badge>
      </InspectorField>
      <InspectorField label={t("label.risk")}>{t(`enum.risk.${data.risk_level}`)}</InspectorField>
      <InspectorField label={t("label.agent")}>{data.agent}</InspectorField>
      <div className="lg:col-span-2">
        <InspectorField label={t("label.description")}>{data.reason}</InspectorField>
      </div>
    </div>
  );
}

function FallbackInspector({ item }: { item: SelectedItem }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-x-8 gap-y-2">
      <InspectorField label={t("label.type")}>{item.type}</InspectorField>
      <InspectorField label="ID">{item.id}</InspectorField>
      {item.label ? <InspectorField label={t("label.summary")}>{item.label}</InspectorField> : null}
    </div>
  );
}

export function InspectorPanel() {
  const { t } = useI18n();
  const { selected, inspectorOpen, setInspectorOpen, clear } = useSelection();
  const { loading, result } = useInspectorData(selected);

  if (!inspectorOpen || !selected) return null;

  return (
    <div className="panel col-span-full animate-in slide-in-from-bottom-2 duration-200 lg:col-start-2">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/8 px-5 py-3">
        <div className="flex items-center gap-3">
          <p className="text-xs uppercase tracking-[0.24em] text-muted">{t("inspector.eyebrow")}</p>
          <Badge tone="info">{selected.type}</Badge>
          <span className="font-mono text-xs text-muted">{selected.id.slice(0, 12)}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setInspectorOpen(false)}
            className="rounded-full border border-white/12 bg-white/5 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-soft transition hover:bg-white/10"
          >
            {t("inspector.collapse")}
          </button>
          <button
            type="button"
            onClick={clear}
            className="rounded-full border border-white/12 bg-white/5 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-soft transition hover:bg-white/10"
          >
            {t("common.close")}
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="px-5 py-4">
        {loading ? (
          <p className="text-sm text-muted">{t("common.working")}</p>
        ) : result ? (
          <>
            {result.type === "task" ? <TaskInspector data={result.data} /> : null}
            {result.type === "agent" ? <AgentInspector data={result.data} /> : null}
            {result.type === "incident" ? <IncidentInspector data={result.data} /> : null}
            {result.type === "approval" ? <ApprovalInspector data={result.data} /> : null}
            {result.type !== "task" &&
            result.type !== "agent" &&
            result.type !== "incident" &&
            result.type !== "approval" ? (
              <FallbackInspector item={selected} />
            ) : null}
          </>
        ) : (
          <FallbackInspector item={selected} />
        )}
      </div>
    </div>
  );
}

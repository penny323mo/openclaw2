"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useActionNotice } from "@/components/dashboard/action-notice-provider";
import { useControlState } from "@/components/dashboard/control-state-provider";
import { useI18n } from "@/components/i18n/language-provider";
import { CopyHandoffButton } from "@/components/incidents/copy-handoff-button";
import { ActionButton } from "@/components/shared/action-button";
import { ActionHints } from "@/components/shared/action-hints";
import { Badge } from "@/components/shared/badge";
import { ControlModeBadge } from "@/components/shared/control-mode-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { getActionMeta } from "@/lib/actions/registry";
import { labelActionName, labelIncidentStatus } from "@/lib/i18n/labels";
import type { ControlActionResult, Incident, IncidentNote, IncidentTimelineEvent, IncidentNoteType, RecoveryAction } from "@/lib/types/openclaw";

const STATUS_OPTIONS: Incident["status"][] = ["open", "acknowledged", "investigating", "mitigated", "resolved"];
const NOTE_TYPE_OPTIONS: IncidentNoteType[] = ["observation", "action", "handoff", "recovery"];

type WorkflowData = {
  notes: IncidentNote[];
  timeline: IncidentTimelineEvent[];
};

export function IncidentWorkflowPanel({
  incident,
  workflow,
  actions,
  logsHref,
}: {
  incident: Incident;
  workflow: WorkflowData;
  actions: RecoveryAction[];
  logsHref: string;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const { pushNotice, pushResult } = useActionNotice();
  const { state } = useControlState();
  const [owner, setOwner] = useState(incident.owner ?? "");
  const [status, setStatus] = useState<Incident["status"]>(incident.status);
  const [note, setNote] = useState("");
  const [noteType, setNoteType] = useState<IncidentNoteType>("observation");
  const [pending, startTransition] = useTransition();

  function submit(body: Record<string, unknown>) {
    startTransition(async () => {
      const response = await fetch(`/api/incidents/${incident.id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, _uiSource: `/incidents/${incident.id}` }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const message = payload && typeof payload === "object" && "error" in payload ? String(payload.error) : t("actionResult.failed");
        pushNotice({ title: t("actionResult.failed"), detail: message, tone: "danger" });
        return;
      }

      if (payload && typeof payload === "object" && "ok" in payload) {
        pushResult(payload as ControlActionResult);
      }

      if (body.action === "add_note") {
        setNote("");
      }

      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4 rounded-3xl border border-white/8 bg-black/20 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={incident.acknowledged_at ? "info" : "warning"}>
              {incident.acknowledged_at ? t("label.acknowledged") : t("actions.acknowledge")}
            </Badge>
            {incident.owner ? <Badge tone="info">{`${t("label.owner")}: ${incident.owner}`}</Badge> : null}
          </div>

          <div className="space-y-3 rounded-2xl border border-white/8 bg-black/20 p-4">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.handoffSummary")}</p>
              <p className="mt-2 text-sm text-soft">{t("incident.handoffFlowDescription")}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <CopyHandoffButton incidentId={incident.id} tone="emphasis" />
              <CopyHandoffButton incidentId={incident.id} variant="full" />
              <a
                href={`/api/reports/incidents/${encodeURIComponent(incident.id)}/package?format=md`}
                className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft"
              >
                {t("incident.exportPackageMarkdown")}
              </a>
              <a
                href={`/api/reports/incidents/${encodeURIComponent(incident.id)}/package?format=json`}
                className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft"
              >
                {t("incident.exportPackageJson")}
              </a>
              <a
                href={logsHref}
                className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft"
              >
                {t("actions.openRelatedLogs")}
              </a>
              <a
                href={`/actions?target=${encodeURIComponent(incident.related_task ?? incident.id)}`}
                className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft"
              >
                {t("incident.openRelatedActions")}
              </a>
              <a
                href={`/recovery?incident=${encodeURIComponent(incident.id)}`}
                className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft"
              >
                {t("incident.openRelatedRecovery")}
              </a>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-white/8 bg-black/20 p-4">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("section.controls")}</p>
              <p className="mt-2 text-sm text-soft">{t("incident.controlFlowDescription")}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {actions.map((action) => {
                const meta = getActionMeta(action.id);
                return (
                <div key={action.id} className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ControlModeBadge mode={action.controlMode} />
                    <ActionButton
                      endpoint={`/api/incidents/${incident.id}/actions`}
                      label={labelActionName(t, action.id)}
                      body={{ action: action.id }}
                      risk={action.risk}
                      tone={meta?.tone ?? (action.risk === "critical" ? "danger" : "default")}
                      actionKey={`/api/incidents/${incident.id}/actions:${incident.id}:${action.id}`}
                      confirm={(meta?.requiresConfirmation ?? (action.risk === "high" || action.risk === "critical")) ? t("actionResult.confirmHighRisk") : undefined}
                      sourcePath={`/incidents/${incident.id}`}
                    />
                  </div>
                  {meta ? <ActionHints meta={meta} t={t} compact /> : null}
                </div>
                );
              })}
              {incident.status !== "resolved" ? (
                <ActionButton
                  endpoint={`/api/incidents/${incident.id}/actions`}
                  label={t("actions.resolve")}
                  body={{ action: "resolve" }}
                  risk="low"
                  actionKey={`/api/incidents/${incident.id}/actions:${incident.id}:resolve`}
                  sourcePath={`/incidents/${incident.id}`}
                />
              ) : null}
              {!incident.acknowledged_at && incident.status !== "resolved" ? (
                <ActionButton
                  endpoint={`/api/incidents/${incident.id}/actions`}
                  label={t("actions.acknowledge")}
                  body={{ action: "acknowledge" }}
                  risk="low"
                  actionKey={`/api/incidents/${incident.id}/actions:${incident.id}:acknowledge`}
                  sourcePath={`/incidents/${incident.id}`}
                />
              ) : null}
              <a
                href={`/api/reports/incidents/export?format=md&incidentId=${encodeURIComponent(incident.id)}`}
                className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft"
              >
                {t("incident.exportMarkdown")}
              </a>
              <a
                href={`/api/reports/incidents/export?format=json&incidentId=${encodeURIComponent(incident.id)}`}
                className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft"
              >
                {t("incident.exportJson")}
              </a>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-2">
              <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.incidentOwner")}</span>
              <div className="flex gap-2">
                <input
                  value={owner}
                  onChange={(event) => setOwner(event.target.value)}
                  placeholder={t("incident.ownerPlaceholder")}
                  className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted"
                />
                <button
                  type="button"
                  disabled={state.readOnly || pending || owner.trim().length === 0}
                  onClick={() => submit({ action: "set_owner", owner })}
                  className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {pending ? t("common.saving") : t("actions.setOwner")}
                </button>
              </div>
            </label>

            <label className="space-y-2">
              <span className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.lifecycle")}</span>
              <div className="flex gap-2">
                <select
                  value={status}
                  onChange={(event) => setStatus(event.target.value as Incident["status"])}
                  className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none"
                >
                  {STATUS_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {labelIncidentStatus(t, option)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={state.readOnly || pending}
                  onClick={() => submit({ action: "set_status", status })}
                  className="rounded-full border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-soft disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {pending ? t("common.saving") : t("actions.updateStatus")}
                </button>
              </div>
            </label>
          </div>
        </div>

        <div className="space-y-3 rounded-3xl border border-white/8 bg-black/20 p-4">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("section.notes")}</p>
            <p className="mt-2 text-sm text-soft">{t("empty.noIncidentNotes.description")}</p>
          </div>
          <div className="grid gap-3">
            <select
              value={noteType}
              onChange={(event) => setNoteType(event.target.value as IncidentNoteType)}
              className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none"
            >
              {NOTE_TYPE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {t(`enum.incidentNoteType.${option}`)}
                </option>
              ))}
            </select>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={4}
              placeholder={t("incident.notePlaceholder")}
              className="rounded-3xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted"
            />
            <button
              type="button"
              disabled={state.readOnly || pending || note.trim().length === 0}
              onClick={() => submit({ action: "add_note", note, noteType })}
              className="rounded-full border border-cyan-400/30 bg-cyan-400/12 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-white disabled:cursor-not-allowed disabled:opacity-45"
            >
              {pending ? t("common.saving") : t("actions.addNote")}
            </button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="space-y-3 rounded-3xl border border-white/8 bg-black/20 p-4">
          <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("label.incidentNotes")}</p>
          {workflow.notes.length === 0 ? (
            <EmptyState title={t("empty.noIncidentNotes.title")} description={t("empty.noIncidentNotes.description")} />
          ) : (
            workflow.notes.slice(0, 6).map((item) => (
              <article key={item.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge tone="info">{t(`enum.incidentNoteType.${item.note_type}`)}</Badge>
                  <p className="text-xs uppercase tracking-[0.16em] text-muted">{new Date(item.created_at).toLocaleString()}</p>
                </div>
                <p className="mt-3 text-sm text-white">{item.body}</p>
                <p className="mt-2 text-xs uppercase tracking-[0.16em] text-muted">{item.author}</p>
              </article>
            ))
          )}
        </div>

        <div className="space-y-3 rounded-3xl border border-white/8 bg-black/20 p-4">
          <p className="text-xs uppercase tracking-[0.2em] text-muted">{t("label.timeline")}</p>
          {workflow.timeline.length === 0 ? (
            <EmptyState title={t("empty.noTimeline.title")} description={t("empty.noTimeline.description")} />
          ) : (
            workflow.timeline.slice(0, 10).map((entry) => (
              <article key={entry.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-white">{entry.title}</p>
                    <p className="mt-2 text-sm text-soft">{entry.detail}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {entry.control_mode ? <ControlModeBadge mode={entry.control_mode} /> : null}
                    {entry.to_status ? <Badge tone={entry.to_status === "resolved" ? "success" : "warning"}>{labelIncidentStatus(t, entry.to_status)}</Badge> : null}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs uppercase tracking-[0.16em] text-muted">
                  <span>{new Date(entry.timestamp).toLocaleString()}</span>
                  {entry.actor ? <span>{entry.actor}</span> : null}
                  {entry.owner ? <span>{`${t("label.owner")}: ${entry.owner}`}</span> : null}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

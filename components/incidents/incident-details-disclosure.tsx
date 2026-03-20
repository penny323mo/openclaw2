"use client";

import { useState } from "react";
import { IncidentWorkflowPanel } from "@/components/incidents/incident-workflow-panel";
import { FieldTruthDetails } from "@/components/shared/field-truth";
import { TruthBadges } from "@/components/shared/truth-badges";
import { useI18n } from "@/components/i18n/language-provider";
import type { FieldTruthMap, Incident, IncidentNote, IncidentTimelineEvent, RecoveryAction, TruthMeta } from "@/lib/types/openclaw";

type IncidentWorkflowView = {
  notes: IncidentNote[];
  timeline: IncidentTimelineEvent[];
};

export function IncidentDetailsDisclosure({
  defaultOpen,
  incident,
  snapshotMeta,
  truth,
  workflow,
  actions,
  logsHref,
}: {
  defaultOpen: boolean;
  incident: Incident;
  snapshotMeta: TruthMeta;
  truth?: FieldTruthMap | null;
  workflow: IncidentWorkflowView;
  actions: RecoveryAction[];
  logsHref: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(defaultOpen);

  return (
    <details
      className="rounded-3xl border border-white/8 bg-black/20 p-4"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.18em] text-muted">
        {t("common.viewDetails")}
      </summary>
      {open ? (
        <div className="mt-4 space-y-4">
          <TruthBadges meta={snapshotMeta} />
          <div className="flex flex-wrap gap-3">
            <FieldTruthDetails meta={truth?.severity} />
            <FieldTruthDetails meta={truth?.status} />
            <FieldTruthDetails meta={truth?.owner} />
            <FieldTruthDetails meta={truth?.acknowledged_at} />
            <FieldTruthDetails meta={truth?.related_task} />
          </div>
          <IncidentWorkflowPanel incident={incident} workflow={workflow} actions={actions} logsHref={logsHref} />
        </div>
      ) : null}
    </details>
  );
}

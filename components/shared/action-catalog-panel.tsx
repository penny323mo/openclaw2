"use client";

import { useState } from "react";
import { useControlState } from "@/components/dashboard/control-state-provider";
import { useI18n } from "@/components/i18n/language-provider";
import type { ActionCatalogEntry } from "@/lib/i18n/labels";
import type { ActionEntityType } from "@/lib/actions/registry";
import type { RiskLevel } from "@/lib/types/openclaw";

type CatalogFilter = "all" | "safeModeOk" | "confirmation" | "highRisk";

const ENTITY_ORDER: ActionEntityType[] = ["approval", "incident", "task", "schedule", "system"];

const RISK_TONE: Record<RiskLevel, string> = {
  low: "border-emerald-400/20 bg-emerald-400/8 text-ok",
  medium: "border-amber-400/20 bg-amber-400/8 text-warn",
  high: "border-rose-400/20 bg-rose-400/8 text-danger",
  critical: "border-rose-500/30 bg-rose-500/12 text-danger",
};

function RiskBadge({ risk }: { risk: RiskLevel }) {
  return (
    <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] ${RISK_TONE[risk]}`}>
      {risk}
    </span>
  );
}

function PropertyBadge({ label, tone }: { label: string; tone: "ok" | "warn" | "muted" }) {
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] ${
        tone === "warn"
          ? "border border-amber-400/20 bg-amber-400/8 text-warn"
          : tone === "ok"
            ? "border border-emerald-400/20 bg-emerald-400/8 text-ok"
            : "border border-white/8 bg-white/4 text-muted"
      }`}
    >
      {label}
    </span>
  );
}

function CatalogEntry({
  entry,
  showDebug,
}: {
  entry: ActionCatalogEntry;
  showDebug: boolean;
}) {
  const isDisabled = !!entry.disabledReason;

  return (
    <div className={`rounded-2xl border p-4 transition ${isDisabled ? "border-white/6 bg-black/10 opacity-70" : "border-white/10 bg-black/20"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <p className="text-sm font-medium text-white">{entry.label}</p>
          <p className="text-[11px] leading-snug text-muted">{entry.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <RiskBadge risk={entry.risk} />
          {entry.requiresConfirmation && <PropertyBadge label="Confirm" tone="warn" />}
          {entry.idempotent && <PropertyBadge label="Idempotent" tone="ok" />}
          {entry.repeatable && !entry.idempotent && <PropertyBadge label="Repeatable" tone="ok" />}
          {!entry.repeatable && !entry.idempotent && <PropertyBadge label="One-shot" tone="muted" />}
          {entry.allowedInSafeMode && <PropertyBadge label="Safe-mode OK" tone="ok" />}
        </div>
      </div>

      {isDisabled && (
        <p className="mt-2 text-[11px] text-warn">{entry.disabledReason}</p>
      )}

      {showDebug && entry.disabledReasonKey && (
        <p className="mt-1 font-mono text-[10px] text-muted">
          key: {entry.disabledReasonKey}
        </p>
      )}
    </div>
  );
}

export function ActionCatalogPanel({ catalog }: { catalog: ActionCatalogEntry[] }) {
  const [filter, setFilter] = useState<CatalogFilter>("all");
  const [showDebug, setShowDebug] = useState(false);
  const { state } = useControlState();
  const { t } = useI18n();

  const filtered = catalog.filter((entry) => {
    if (filter === "safeModeOk") return entry.allowedInSafeMode;
    if (filter === "confirmation") return entry.requiresConfirmation;
    if (filter === "highRisk") return entry.risk === "high" || entry.risk === "critical";
    return true;
  });

  const grouped = ENTITY_ORDER.map((entityType) => ({
    entityType,
    label: t(`catalog.group.${entityType}`),
    entries: filtered.filter((entry) => entry.entityType === entityType),
  })).filter((group) => group.entries.length > 0);

  const availableCount = filtered.filter((e) => !e.disabledReason).length;
  const disabledCount = filtered.filter((e) => !!e.disabledReason).length;

  const filters: { key: CatalogFilter; labelKey: string }[] = [
    { key: "all", labelKey: "catalog.filter.all" },
    { key: "safeModeOk", labelKey: "catalog.filter.safeModeOk" },
    { key: "confirmation", labelKey: "catalog.filter.confirmation" },
    { key: "highRisk", labelKey: "catalog.filter.highRisk" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition ${
                filter === f.key
                  ? "border-cyan-400/30 bg-cyan-400/12 text-white"
                  : "border-white/10 bg-white/4 text-muted hover:border-white/20 hover:text-soft"
              }`}
            >
              {t(f.labelKey)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[11px] text-muted">
            {availableCount} {t("catalog.available")} / {disabledCount} {t("catalog.disabled")}
          </span>
          <button
            type="button"
            onClick={() => setShowDebug((prev) => !prev)}
            className={`rounded-full border px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.14em] transition ${
              showDebug
                ? "border-cyan-400/30 bg-cyan-400/12 text-white"
                : "border-white/8 bg-white/4 text-muted hover:text-soft"
            }`}
          >
            {t("catalog.debugContext")}
          </button>
        </div>
      </div>

      {showDebug && (
        <div className="rounded-2xl border border-cyan-400/15 bg-cyan-400/5 p-3 font-mono text-[11px] text-soft">
          <p className="text-[10px] uppercase tracking-[0.14em] text-muted">{t("catalog.policyContext")}</p>
          <p className="mt-1">safeMode: {String(state.safeMode)} | readOnly: {String(state.readOnly)} | role: operator | env: local</p>
        </div>
      )}

      {grouped.map((group) => (
        <div key={group.entityType}>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted">
            {group.label}
          </p>
          <div className="grid gap-2">
            {group.entries.map((entry) => (
              <CatalogEntry key={entry.key} entry={entry} showDebug={showDebug} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

"use client";

import { ActionButton } from "@/components/shared/action-button";
import { Badge } from "@/components/shared/badge";
import { useDashboardDisplayMode } from "@/components/dashboard/display-mode-provider";
import { useI18n } from "@/components/i18n/language-provider";
import type { SnapshotDiagnostics, TruthMeta } from "@/lib/types/openclaw";

function toneForSnapshotState(state: SnapshotDiagnostics["snapshotState"]) {
  if (state === "live") return "success";
  if (state === "cached") return "info";
  if (state === "stale-while-revalidate") return "warning";
  return "default";
}

function formatAbsolute(value: string | null | undefined, locale: "en" | "zh-Hant") {
  if (!value) {
    return null;
  }
  return new Date(value).toLocaleString(locale === "zh-Hant" ? "zh-Hant" : "en");
}

function formatAge(ageMs: number | null | undefined, locale: "en" | "zh-Hant") {
  if (ageMs == null) {
    return null;
  }
  const totalSeconds = Math.max(Math.round(ageMs / 1000), 0);
  if (totalSeconds >= 3600) {
    const hours = Math.round(totalSeconds / 3600);
    return locale === "zh-Hant" ? `${hours} 小時` : `${hours}h`;
  }
  if (totalSeconds >= 60) {
    const minutes = Math.round(totalSeconds / 60);
    return locale === "zh-Hant" ? `${minutes} 分鐘` : `${minutes}m`;
  }
  return locale === "zh-Hant" ? `${totalSeconds} 秒` : `${totalSeconds}s`;
}

function describeCacheOrigin(origin: SnapshotDiagnostics["cache"]["origin"], t: (key: string) => string) {
  return t(`ops.cacheOrigin.${origin}`);
}

function describeCacheHitState(state: SnapshotDiagnostics["cache"]["cacheState"], t: (key: string) => string) {
  return state === "hit" ? t("ops.cacheHit") : t("ops.cacheMiss");
}

function summarizeSnapshot(diagnostics: SnapshotDiagnostics | undefined, t: (key: string) => string) {
  if (!diagnostics) {
    return null;
  }

  const parts = [describeCacheHitState(diagnostics.cache.cacheState, t), describeCacheOrigin(diagnostics.cache.origin, t)];
  if (diagnostics.cache.backgroundRefresh) {
    parts.push(t("ops.backgroundRefresh"));
  }

  return parts.join(" • ");
}

export function SnapshotStatusRail({
  meta,
  diagnostics,
  refreshScope,
  staleMessage,
  showDiagnostics = true,
  className,
}: {
  meta: TruthMeta;
  diagnostics?: SnapshotDiagnostics;
  refreshScope?: string;
  staleMessage: string;
  showDiagnostics?: boolean;
  className?: string;
}) {
  const { locale, t } = useI18n();
  const { isDev } = useDashboardDisplayMode();
  const updatedLabel = formatAbsolute(meta.updatedAt, locale) ?? t("truth.updatedUnknown");
  const ageLabel = formatAge(diagnostics?.cache.ageMs, locale);
  const lastRefreshLabel = formatAbsolute(diagnostics?.cache.lastSuccessfulRefreshAt, locale) ?? t("truth.updatedUnknown");
  const staleAtLabel = formatAbsolute(diagnostics?.cache.staleAt, locale) ?? t("truth.updatedUnknown");
  const expiresAtLabel = formatAbsolute(diagnostics?.cache.expiresAt, locale) ?? t("truth.updatedUnknown");
  const thresholdLabel = formatAge(diagnostics?.warning.thresholdMs, locale);
  const snapshotSummary = summarizeSnapshot(diagnostics, t);

  return (
    <section className={`rounded-3xl border border-white/10 bg-white/[0.03] p-4 ${className ?? ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Badge tone={diagnostics ? toneForSnapshotState(diagnostics.snapshotState) : "default"}>
              {diagnostics ? t(`ops.state.${diagnostics.snapshotState}`) : t("truth.updatedUnknown")}
            </Badge>
            {diagnostics?.warning.stale ? <Badge tone="warning">{t("ops.staleWarning")}</Badge> : null}
          </div>
          {snapshotSummary ? <p className="text-sm text-soft">{snapshotSummary}</p> : null}
          <div className="grid gap-2 text-xs text-soft md:grid-cols-3">
            <p>{t("label.lastUpdated")}: <span suppressHydrationWarning>{updatedLabel}</span></p>
            <p>{t("ops.snapshotAge")}: <span suppressHydrationWarning>{ageLabel ?? t("truth.updatedUnknown")}</span></p>
            <p>{t("ops.lastSuccessfulRefresh")}: <span suppressHydrationWarning>{lastRefreshLabel}</span></p>
          </div>
          {diagnostics?.warning.stale ? (
            <div className="rounded-2xl border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-sm text-warn">
              <span className="font-semibold uppercase tracking-[0.16em]">{t("ops.staleWarning")}</span> {staleMessage}
            </div>
          ) : null}
        </div>

        {refreshScope ? (
          <ActionButton
            endpoint="/api/refresh"
            label={t("actions.refreshNow")}
            pendingLabel={t("ops.refreshing")}
            body={{ scope: refreshScope }}
            risk="low"
            allowInReadOnly
            allowInSafeMode
          />
        ) : null}
      </div>

      {showDiagnostics && isDev && diagnostics ? (
        <details className="mt-4 rounded-2xl border border-white/8 bg-black/20 p-3 text-xs text-soft">
          <summary className="cursor-pointer list-none font-semibold uppercase tracking-[0.18em] text-muted">
            {t("ops.cacheDiagnostics")}
          </summary>
          <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            <p>{t("label.snapshotState")}: {t(`ops.state.${diagnostics.snapshotState}`)}</p>
            <p>{t("label.cacheState")}: {describeCacheHitState(diagnostics.cache.cacheState, t)}</p>
            <p>{t("label.snapshotSource")}: {describeCacheOrigin(diagnostics.cache.origin, t)}</p>
            <p>{t("label.backgroundRefresh")}: {diagnostics.cache.backgroundRefresh ? t("enum.yes") : t("enum.no")}</p>
            <p>{t("label.refreshable")}: {diagnostics.cache.refreshable ? t("enum.yes") : t("enum.no")}</p>
            <p>{t("label.staleThreshold")}: <span suppressHydrationWarning>{thresholdLabel ?? t("truth.updatedUnknown")}</span></p>
            <p>{t("label.cacheKey")}: <span className="font-mono">{diagnostics.cache.cacheKey}</span></p>
            <p>{t("label.staleAt")}: <span suppressHydrationWarning>{staleAtLabel}</span></p>
            <p>{t("label.expiresAt")}: <span suppressHydrationWarning>{expiresAtLabel}</span></p>
            <p>{t("label.exactPath")}: <span className="font-mono">{meta.path}</span></p>
          </div>
        </details>
      ) : null}
    </section>
  );
}

import type { ActionMeta } from "@/lib/actions/registry";
import type { Translator } from "@/lib/i18n";

/**
 * Renders compact semantic badges for an action's metadata,
 * plus an optional human-readable description line underneath.
 * Designed to sit alongside ActionButton or in audit detail panels.
 *
 * Only renders badges that carry useful information for the operator —
 * "low risk" is not shown (it's the default), but "high risk" is.
 */
export function ActionHints({
  meta,
  t,
  compact,
  disabledReason,
}: {
  meta: ActionMeta;
  t: Translator;
  compact?: boolean;
  /** Pre-resolved i18n key from resolveDisabledReason, if any */
  disabledReason?: string | null;
}) {
  const hints: Array<{ label: string; tone: "muted" | "warn" | "ok" }> = [];

  if (meta.risk === "high" || meta.risk === "critical") {
    hints.push({ label: t(`enum.risk.${meta.risk}`), tone: "warn" });
  }

  if (meta.requiresConfirmation) {
    hints.push({ label: t("actionHint.confirmRequired"), tone: "warn" });
  }

  if (meta.idempotent) {
    hints.push({ label: t("actionHint.idempotent"), tone: "ok" });
  } else if (meta.repeatable) {
    hints.push({ label: t("actionHint.repeatable"), tone: "ok" });
  } else {
    hints.push({ label: t("actionHint.oneShot"), tone: "muted" });
  }

  if (meta.allowedInSafeMode && (meta.risk === "medium" || meta.risk === "high")) {
    hints.push({ label: t("actionHint.safeModeSafe"), tone: "ok" });
  }

  const description = meta.descriptionKey ? t(meta.descriptionKey) : null;
  const resolvedDisabled = disabledReason ? t(disabledReason) : null;

  if (hints.length === 0 && !description && !resolvedDisabled) return null;

  return (
    <span className={`inline-flex flex-col gap-0.5 ${compact ? "" : "mt-1"}`}>
      {hints.length > 0 && (
        <span className="inline-flex flex-wrap gap-1.5">
          {hints.map((hint) => (
            <span
              key={hint.label}
              className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] ${
                hint.tone === "warn"
                  ? "border border-amber-400/20 bg-amber-400/8 text-warn"
                  : hint.tone === "ok"
                    ? "border border-emerald-400/20 bg-emerald-400/8 text-ok"
                    : "border border-white/8 bg-white/4 text-muted"
              }`}
            >
              {hint.label}
            </span>
          ))}
        </span>
      )}
      {description && !compact && (
        <span className="text-[11px] leading-snug text-muted">{description}</span>
      )}
      {resolvedDisabled && (
        <span className="text-[11px] leading-snug text-warn">{resolvedDisabled}</span>
      )}
    </span>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import clsx from "clsx";
import { useActionNotice } from "@/components/dashboard/action-notice-provider";
import { useControlState } from "@/components/dashboard/control-state-provider";
import { useI18n } from "@/components/i18n/language-provider";
import { resolveDisabledReason } from "@/lib/actions/registry";
import type { ActionMeta } from "@/lib/actions/registry";
import type { ControlActionResult } from "@/lib/types/openclaw";
import type { RiskLevel } from "@/lib/types/openclaw";

/* ── duplicate-submit guard (module-level, no provider) ── */
const inflight = new Set<string>();

export function ActionButton({
  endpoint,
  label,
  pendingLabel,
  method = "POST",
  body,
  risk = "low",
  disabled,
  tone = "default",
  onResult,
  refresh = true,
  allowInReadOnly = false,
  allowInSafeMode = false,
  className,
  actionKey,
  confirm,
  sourcePath,
  meta,
}: {
  endpoint: string;
  label: string;
  pendingLabel?: string;
  method?: "POST" | "PATCH";
  body?: Record<string, unknown>;
  risk?: RiskLevel;
  disabled?: boolean;
  tone?: "default" | "danger";
  onResult?: (payload: unknown) => void;
  refresh?: boolean;
  allowInReadOnly?: boolean;
  allowInSafeMode?: boolean;
  className?: string;
  /** Stable dedup key — e.g. `${endpoint}:${entityId}:${action}` */
  actionKey?: string;
  /** If set AND risk is high/critical, shown via window.confirm before submit */
  confirm?: string;
  /** UI page path recorded in audit log for attribution */
  sourcePath?: string;
  /** Optional ActionMeta — if provided, disabledReason is evaluated from it */
  meta?: ActionMeta;
}) {
  const router = useRouter();
  const { state } = useControlState();
  const { pushNotice, pushResult } = useActionNotice();
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const blockedByReadOnly = state.readOnly && !allowInReadOnly;
  const blockedBySafeMode = state.safeMode && !allowInSafeMode && (risk === "high" || risk === "critical");
  const blockedByMode = blockedByReadOnly || blockedBySafeMode;

  /* ── metadata-driven disabled reason ── */
  const metaDisabledKey = meta
    ? resolveDisabledReason(meta, {
        safeMode: state.safeMode,
        readOnly: state.readOnly,
        userRole: "operator",
        environment: "local",
      })
    : null;

  const key = actionKey ?? endpoint;
  const isDisabled = disabled || pending || blockedByMode || !!metaDisabledKey || inflight.has(key);

  return (
    <button
      type="button"
      disabled={isDisabled}
      title={metaDisabledKey ? t(metaDisabledKey) : undefined}
      className={clsx(
        "rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] transition",
        tone === "danger"
          ? "border-rose-400/30 bg-rose-400/10 text-danger enabled:hover:bg-rose-400/20"
          : "border-white/12 bg-white/5 text-soft enabled:hover:border-white/25 enabled:hover:bg-white/12 enabled:hover:text-white",
        className,
        isDisabled && "cursor-not-allowed opacity-45",
      )}
      onClick={() => {
        if (blockedByMode) {
          const detail = blockedByReadOnly
            ? t("actionResult.readOnlyBlocked")
            : t("actionResult.safeModeBlocked");
          pushNotice({ title: t("actionResult.blocked"), detail, tone: "warning" });
          return;
        }
        if (metaDisabledKey) {
          pushNotice({ title: t("actionResult.blocked"), detail: t(metaDisabledKey), tone: "warning" });
          return;
        }
        if (inflight.has(key)) return;

        /* confirmation gate for high / critical risk */
        if (confirm && (risk === "high" || risk === "critical")) {
          if (!window.confirm(confirm)) return;
        }

        inflight.add(key);
        startTransition(async () => {
          try {
            const outBody = sourcePath ? { ...body, _uiSource: sourcePath } : body;
            const response = await fetch(endpoint, {
              method,
              headers: { "Content-Type": "application/json" },
              body: outBody ? JSON.stringify(outBody) : undefined,
            });

            const payload = await response.json().catch(() => null);
            if (response.ok) {
              if (payload && typeof payload === "object" && "ok" in payload) {
                pushResult(payload as ControlActionResult);
              }
              onResult?.(payload);
              if (refresh) {
                router.refresh();
              }
              return;
            }

            const message = payload && typeof payload === "object" && "error" in payload ? String(payload.error) : t("actionResult.failed");
            pushNotice({ title: t("actionResult.failed"), detail: message, tone: "danger" });
          } finally {
            inflight.delete(key);
          }
        });
      }}
    >
      {pending ? pendingLabel ?? t("common.working") : label}
    </button>
  );
}

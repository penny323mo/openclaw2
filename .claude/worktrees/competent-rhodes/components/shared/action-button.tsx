"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import clsx from "clsx";
import { useActionNotice } from "@/components/dashboard/action-notice-provider";
import { useControlState } from "@/components/dashboard/control-state-provider";
import { useI18n } from "@/components/i18n/language-provider";
import type { ControlActionResult } from "@/lib/types/openclaw";
import type { RiskLevel } from "@/lib/types/openclaw";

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
}) {
  const router = useRouter();
  const { state } = useControlState();
  const { pushNotice, pushResult } = useActionNotice();
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const blockedByReadOnly = state.readOnly && !allowInReadOnly;
  const blockedBySafeMode = state.safeMode && !allowInSafeMode && (risk === "high" || risk === "critical");
  const blockedByMode = blockedByReadOnly || blockedBySafeMode;
  const isDisabled = disabled || pending || blockedByMode;

  return (
    <button
      type="button"
      disabled={isDisabled}
      className={clsx(
        "rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] transition",
        tone === "danger"
          ? "border-rose-400/30 bg-rose-400/10 text-danger enabled:hover:bg-rose-400/20"
          : "border-white/12 bg-white/5 text-soft enabled:hover:border-white/25 enabled:hover:bg-white/12 enabled:hover:text-white",
        isDisabled && "cursor-not-allowed opacity-45",
      )}
      onClick={() => {
        if (blockedByMode) {
          pushNotice({ title: t("actionResult.blocked"), detail: t("actionResult.blocked"), tone: "warning" });
          return;
        }
        startTransition(async () => {
          const response = await fetch(endpoint, {
            method,
            headers: { "Content-Type": "application/json" },
            body: body ? JSON.stringify(body) : undefined,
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

          const message = payload && typeof payload === "object" && "error" in payload ? String(payload.error) : "Action failed";
          pushNotice({ title: t("actionResult.blocked"), detail: message, tone: "danger" });
          window.alert(message);
        });
      }}
    >
      {pending ? pendingLabel ?? t("common.working") : label}
    </button>
  );
}

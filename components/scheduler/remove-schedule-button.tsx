"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useActionNotice } from "@/components/dashboard/action-notice-provider";
import { useControlState } from "@/components/dashboard/control-state-provider";
import { useI18n } from "@/components/i18n/language-provider";
import type { ControlActionResult } from "@/lib/types/openclaw";

export function RemoveScheduleButton({
  scheduleId,
  scheduleName,
}: {
  scheduleId: string;
  scheduleName: string;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const { pushNotice, pushResult } = useActionNotice();
  const { state } = useControlState();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={state.readOnly || pending}
      className="rounded-full border border-rose-400/30 bg-rose-400/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-danger disabled:cursor-not-allowed disabled:opacity-45"
      onClick={() => {
        if (!window.confirm(t("scheduler.remove.confirm").replace("{name}", scheduleName))) {
          return;
        }
        startTransition(async () => {
          try {
            const response = await fetch(`/api/schedules/${scheduleId}/actions`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "remove", _uiSource: "/scheduler" }),
            });
            const result = (await response.json().catch(() => null)) as ControlActionResult | { error?: string } | null;
            if (!response.ok || !result || typeof result !== "object" || !("ok" in result)) {
              throw new Error((result && "error" in result && typeof result.error === "string" ? result.error : null) ?? "Failed to remove scheduler job.");
            }
            pushResult(result);
            router.refresh();
          } catch (error) {
            pushNotice({
              title: t("actionResult.failed"),
              detail: error instanceof Error ? error.message : t("actionResult.failed"),
              tone: "danger",
            });
          }
        });
      }}
    >
      {pending ? t("common.working") : t("scheduler.remove.submit")}
    </button>
  );
}

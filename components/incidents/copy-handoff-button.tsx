"use client";

import { useTransition } from "react";
import clsx from "clsx";
import { useActionNotice } from "@/components/dashboard/action-notice-provider";
import { useI18n } from "@/components/i18n/language-provider";

export function CopyHandoffButton({
  incidentId,
  variant = "short",
  tone = "default",
}: {
  incidentId: string;
  variant?: "short" | "full";
  tone?: "default" | "emphasis";
}) {
  const { locale, t } = useI18n();
  const { pushNotice } = useActionNotice();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      className={clsx(
        "rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] disabled:cursor-not-allowed disabled:opacity-45",
        tone === "emphasis"
          ? "border-cyan-400/30 bg-cyan-400/12 text-white"
          : "border-white/12 bg-white/5 text-soft",
      )}
      onClick={() => {
        startTransition(async () => {
          try {
            const response = await fetch(`/api/incidents/${incidentId}/handoff?variant=${variant}&locale=${encodeURIComponent(locale)}`);
            if (!response.ok) {
              throw new Error("Failed to load handoff summary.");
            }
            const text = await response.text();
            await navigator.clipboard.writeText(text);
            pushNotice({
              title: t("label.handoffSummary"),
              detail: variant === "full" ? t("incident.fullSummaryCopied") : t("incident.summaryCopied"),
              tone: "success",
            });
          } catch (error) {
            pushNotice({
              title: t("actionResult.blocked"),
              detail: error instanceof Error ? error.message : "Failed to copy handoff summary.",
              tone: "danger",
            });
          }
        });
      }}
    >
      {pending ? t("incident.copyingSummary") : variant === "full" ? t("incident.copyFullSummary") : t("incident.copySummary")}
    </button>
  );
}

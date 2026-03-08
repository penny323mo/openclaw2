"use client";

import { Badge } from "@/components/shared/badge";
import { useI18n } from "@/components/i18n/language-provider";
import { formatFreshness, truthToneFromMeta } from "@/lib/openclaw/truth";
import type { TruthMeta } from "@/lib/types/openclaw";

export function TruthBadges({
  meta,
  className,
}: {
  meta: TruthMeta;
  className?: string;
}) {
  const { locale, t } = useI18n();
  const freshness = formatFreshness(meta.updatedAt, locale);
  const confidenceLabel =
    meta.confidence === "high"
      ? t("truth.high")
      : meta.confidence === "medium"
        ? t("truth.medium")
        : meta.confidence === "derived"
          ? t("truth.derived")
          : t("truth.overlay");
  const freshnessLabel = freshness ? `${t("label.freshness")}: ${freshness}` : `${t("label.freshness")}: ${t("truth.updatedUnknown")}`;

  return (
    <div className={`flex flex-wrap gap-2 ${className ?? ""}`}>
      <Badge tone="info">{t(`truth.source.${meta.sourceType}`)}</Badge>
      <Badge tone={truthToneFromMeta(meta)}>{confidenceLabel}</Badge>
      <Badge tone={meta.fallback ? "warning" : "success"}>{meta.fallback ? t("truth.fallbackPresent") : t("truth.noFallback")}</Badge>
      <Badge tone="default">
        <span suppressHydrationWarning>{freshnessLabel}</span>
      </Badge>
    </div>
  );
}

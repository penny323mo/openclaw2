import type { Locale } from "@/lib/i18n";
import type { TruthConfidence, TruthMeta } from "@/lib/types/openclaw";

export function truthToneFromConfidence(confidence: TruthConfidence) {
  if (confidence === "high") return "success";
  if (confidence === "medium") return "info";
  if (confidence === "derived") return "warning";
  return "default";
}

export function truthToneFromMeta(meta: TruthMeta) {
  if (meta.confidence === "overlay" || meta.sourceType === "dashboard_overlay") return "default";
  return truthToneFromConfidence(meta.confidence);
}

export function formatFreshness(updatedAt: string | null, locale: Locale) {
  if (!updatedAt) {
    return null;
  }

  const diffMs = new Date(updatedAt).getTime() - Date.now();
  const diffSeconds = Math.round(diffMs / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale === "zh-Hant" ? "zh-Hant" : "en", { numeric: "auto" });

  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
    ["second", 1],
  ];

  for (const [unit, seconds] of units) {
    if (Math.abs(diffSeconds) >= seconds || unit === "second") {
      return rtf.format(Math.round(diffSeconds / seconds), unit);
    }
  }

  return null;
}

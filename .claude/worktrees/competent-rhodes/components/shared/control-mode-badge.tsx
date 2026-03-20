"use client";

import { Badge } from "@/components/shared/badge";
import { useI18n } from "@/components/i18n/language-provider";
import { labelControlMode } from "@/lib/i18n/labels";
import type { ControlMode } from "@/lib/types/openclaw";

export function ControlModeBadge({ mode }: { mode: ControlMode }) {
  const { t } = useI18n();
  const tone = mode === "native" ? "success" : mode === "semi-native" ? "info" : "default";
  return <Badge tone={tone}>{labelControlMode(t, mode)}</Badge>;
}

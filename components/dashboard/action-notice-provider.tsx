"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useI18n } from "@/components/i18n/language-provider";
import { Badge } from "@/components/shared/badge";
import { labelControlMode } from "@/lib/i18n/labels";
import type { ControlActionResult } from "@/lib/types/openclaw";

type ActionNotice = {
  id: number;
  title: string;
  detail: string;
  tone: "default" | "success" | "warning" | "danger" | "info";
};

type ActionNoticeContextValue = {
  pushNotice: (notice: Omit<ActionNotice, "id">) => void;
  pushResult: (result: ControlActionResult) => void;
};

const ActionNoticeContext = createContext<ActionNoticeContextValue | null>(null);

export function ActionNoticeProvider({ children }: { children: React.ReactNode }) {
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const { t } = useI18n();

  useEffect(() => {
    if (!notice) {
      return;
    }
    const timeout = window.setTimeout(() => setNotice(null), 4200);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  function pushNotice(nextNotice: Omit<ActionNotice, "id">) {
    setNotice({ id: Date.now(), ...nextNotice });
  }

  function pushResult(result: ControlActionResult) {
    const isAlreadyApplied = result.status === "already_applied";
    const detailParts = [result.message];
    if (result.controlExplanation) {
      detailParts.push(result.controlExplanation);
    }
    if (result.controlLimitation) {
      detailParts.push(result.controlLimitation);
    }
    if (result.sourcePath) {
      detailParts.push(result.sourcePath);
    }
    pushNotice({
      title: isAlreadyApplied
        ? t("actionResult.alreadyApplied")
        : labelControlMode(t, result.controlMode),
      detail: detailParts.filter(Boolean).join(" • "),
      tone: isAlreadyApplied
        ? "info"
        : result.controlMode === "native"
          ? "success"
          : result.controlMode === "semi-native"
            ? "info"
            : "default",
    });
  }

  return (
    <ActionNoticeContext.Provider value={{ pushNotice, pushResult }}>
      {children}
      {notice ? (
        <div className="pointer-events-none fixed bottom-5 right-5 z-50 max-w-sm rounded-3xl border border-white/12 bg-[#07121b]/96 p-4 shadow-2xl backdrop-blur">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <p className="text-sm font-semibold text-white">{notice.title}</p>
              <p className="text-sm leading-6 text-soft">{notice.detail}</p>
            </div>
            <Badge tone={notice.tone}>{t("label.status")}</Badge>
          </div>
        </div>
      ) : null}
    </ActionNoticeContext.Provider>
  );
}

export function useActionNotice() {
  const context = useContext(ActionNoticeContext);
  if (!context) {
    throw new Error("Action notice context is missing");
  }
  return context;
}

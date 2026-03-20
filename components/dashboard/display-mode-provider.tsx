"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { DashboardDisplayMode } from "@/lib/dashboard/display-mode";
import { DASHBOARD_DISPLAY_MODE_COOKIE, normalizeDashboardDisplayMode } from "@/lib/dashboard/display-mode";

type DashboardDisplayModeContextValue = {
  mode: DashboardDisplayMode;
  setMode: (mode: DashboardDisplayMode) => void;
  isLite: boolean;
  isDev: boolean;
};

const DashboardDisplayModeContext = createContext<DashboardDisplayModeContextValue | null>(null);

function persistMode(mode: DashboardDisplayMode) {
  window.localStorage.setItem(DASHBOARD_DISPLAY_MODE_COOKIE, mode);
  document.cookie = `${DASHBOARD_DISPLAY_MODE_COOKIE}=${mode}; path=/; max-age=31536000; samesite=lax`;
}

export function DashboardDisplayModeProvider({
  initialMode,
  children,
}: {
  initialMode: DashboardDisplayMode;
  children: React.ReactNode;
}) {
  const [mode, setModeState] = useState<DashboardDisplayMode>(initialMode);

  useEffect(() => {
    persistMode(mode);
  }, [mode]);

  function setMode(nextMode: DashboardDisplayMode) {
    const normalized = normalizeDashboardDisplayMode(nextMode);
    persistMode(normalized);
    setModeState(normalized);
  }

  return (
    <DashboardDisplayModeContext.Provider
      value={{ mode, setMode, isLite: mode === "lite", isDev: mode === "dev" }}
    >
      {children}
    </DashboardDisplayModeContext.Provider>
  );
}

export function useDashboardDisplayMode() {
  const context = useContext(DashboardDisplayModeContext);
  if (!context) {
    throw new Error("Dashboard display mode context is missing");
  }
  return context;
}

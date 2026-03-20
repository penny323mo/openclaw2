"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useEffectEvent } from "react";
import type { ControlState } from "@/lib/types/openclaw";

type ControlContextValue = {
  state: ControlState;
  updateState: (partial: Partial<ControlState>) => void;
};

const ControlStateContext = createContext<ControlContextValue | null>(null);
const DEFAULT_CONTROL_STATE: ControlState = {
  readOnly: false,
  safeMode: false,
  systemPaused: false,
  gatewayOnline: true,
  updatedAt: "",
};

function isControlState(value: unknown): value is ControlState {
  return Boolean(
    value &&
      typeof value === "object" &&
      "readOnly" in value &&
      "safeMode" in value &&
      "systemPaused" in value &&
      "gatewayOnline" in value &&
      "updatedAt" in value,
  );
}

export function ControlStateProvider({
  initialState,
  children,
}: {
  initialState?: ControlState | null;
  children: React.ReactNode;
}) {
  const [state, setState] = useState<ControlState>(initialState ?? DEFAULT_CONTROL_STATE);
  function updateState(partial: Partial<ControlState>) {
    setState((current) => ({
      ...current,
      ...partial,
      updatedAt: partial.updatedAt ?? new Date().toISOString(),
    }));
  }

  const refreshState = useEffectEvent(async (signal?: AbortSignal) => {
    const response = await fetch("/api/control/state", { cache: "no-store", signal });
    if (!response.ok) {
      return;
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    if (!signal?.aborted && isControlState(payload)) {
      setState(payload);
    }
  });

  useEffect(() => {
    const controller = new AbortController();
    void refreshState(controller.signal).catch(() => undefined);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void refreshState().catch(() => undefined);
      }
    };

    window.addEventListener("focus", handleVisibilityChange);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      controller.abort();
      window.removeEventListener("focus", handleVisibilityChange);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  return <ControlStateContext.Provider value={{ state, updateState }}>{children}</ControlStateContext.Provider>;
}

export function useControlState() {
  const context = useContext(ControlStateContext);
  if (!context) {
    throw new Error("Control state context is missing");
  }
  return context;
}

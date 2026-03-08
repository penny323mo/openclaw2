"use client";

import { createContext, useContext, useState } from "react";
import type { ControlState } from "@/lib/types/openclaw";

type ControlContextValue = {
  state: ControlState;
  updateState: (partial: Partial<ControlState>) => void;
};

const ControlStateContext = createContext<ControlContextValue | null>(null);

export function ControlStateProvider({
  initialState,
  children,
}: {
  initialState: ControlState;
  children: React.ReactNode;
}) {
  const [state, setState] = useState(initialState);
  function updateState(partial: Partial<ControlState>) {
    setState((current) => ({
      ...current,
      ...partial,
      updatedAt: partial.updatedAt ?? new Date().toISOString(),
    }));
  }

  return <ControlStateContext.Provider value={{ state, updateState }}>{children}</ControlStateContext.Provider>;
}

export function useControlState() {
  const context = useContext(ControlStateContext);
  if (!context) {
    throw new Error("Control state context is missing");
  }
  return context;
}

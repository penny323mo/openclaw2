"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

export type SelectableItemType = "task" | "agent" | "incident" | "approval" | "event" | "schedule";

export type SelectedItem = {
  type: SelectableItemType;
  id: string;
  label?: string;
};

type SelectionContextValue = {
  selected: SelectedItem | null;
  select: (item: SelectedItem) => void;
  clear: () => void;
  inspectorOpen: boolean;
  setInspectorOpen: (open: boolean) => void;
};

const SelectionContext = createContext<SelectionContextValue | null>(null);

export function SelectionProvider({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<SelectedItem | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const select = useCallback((item: SelectedItem) => {
    setSelected(item);
    setInspectorOpen(true);
  }, []);

  const clear = useCallback(() => {
    setSelected(null);
    setInspectorOpen(false);
  }, []);

  return (
    <SelectionContext value={{ selected, select, clear, inspectorOpen, setInspectorOpen }}>
      {children}
    </SelectionContext>
  );
}

export function useSelection() {
  const ctx = useContext(SelectionContext);
  if (!ctx) {
    throw new Error("useSelection must be used within a SelectionProvider");
  }
  return ctx;
}

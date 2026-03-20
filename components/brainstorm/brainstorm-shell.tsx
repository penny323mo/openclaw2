"use client";

import { useBrainstorm } from "./brainstorm-provider";
import { StartPanel } from "./start-panel";
import { ActiveView } from "./active-view";

export function BrainstormShell() {
  const { session } = useBrainstorm();

  if (session) {
    return <ActiveView />;
  }

  return <StartPanel />;
}

"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { ActivityStream } from "@/components/dashboard/activity-stream";
import { InspectorPanel } from "@/components/dashboard/inspector-panel";
import { SelectionProvider } from "@/components/dashboard/selection-provider";
import { Sidebar } from "@/components/dashboard/sidebar";
import { TopBar } from "@/components/dashboard/topbar";

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isOfficeRoute = pathname === "/office";

  return (
    <SelectionProvider>
      <div className={clsx("min-h-screen px-4 py-4 lg:px-5", isOfficeRoute && "lg:px-4")}>
        <div
          className={clsx(
            "mx-auto grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]",
            isOfficeRoute ? "max-w-[1880px]" : "max-w-[1880px] xl:grid-cols-[17rem_minmax(0,1fr)_20rem]",
            isOfficeRoute && "lg:h-[calc(100vh-2rem)] lg:min-h-[calc(100vh-2rem)] lg:items-stretch",
          )}
        >
          <Sidebar />
          <div className={clsx("relative z-10 min-w-0", isOfficeRoute ? "flex min-h-0 flex-col overflow-hidden space-y-0" : "space-y-4")}>
            {isOfficeRoute ? null : <TopBar />}
            <main
              className={clsx(
                "min-w-0",
                isOfficeRoute ? "flex h-[calc(100vh-2rem)] min-h-[calc(100vh-2rem)] flex-1 flex-col overflow-hidden lg:min-h-0" : "space-y-6",
              )}
            >
              {children}
            </main>
          </div>
          {isOfficeRoute ? null : <ActivityStream />}
          {isOfficeRoute ? null : <InspectorPanel />}
        </div>
      </div>
    </SelectionProvider>
  );
}

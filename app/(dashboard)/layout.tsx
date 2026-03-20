import { getCurrentDashboardDisplayMode } from "@/lib/dashboard/display-mode-server";
import { ActionNoticeProvider } from "@/components/dashboard/action-notice-provider";
import { ControlStateProvider } from "@/components/dashboard/control-state-provider";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { DashboardDisplayModeProvider } from "@/components/dashboard/display-mode-provider";
import { SnapshotStoreProvider } from "@/components/dashboard/snapshot-store-provider";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialMode = await getCurrentDashboardDisplayMode();

  return (
    <DashboardDisplayModeProvider initialMode={initialMode}>
      <ControlStateProvider>
        <SnapshotStoreProvider>
          <ActionNoticeProvider>
            <DashboardShell>{children}</DashboardShell>
          </ActionNoticeProvider>
        </SnapshotStoreProvider>
      </ControlStateProvider>
    </DashboardDisplayModeProvider>
  );
}

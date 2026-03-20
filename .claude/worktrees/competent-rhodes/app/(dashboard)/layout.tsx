import { ActionNoticeProvider } from "@/components/dashboard/action-notice-provider";
import { ControlStateProvider } from "@/components/dashboard/control-state-provider";
import { LiveActivityPanel } from "@/components/dashboard/live-activity-panel";
import { Sidebar } from "@/components/dashboard/sidebar";
import { TopBar } from "@/components/dashboard/topbar";
import { getControlState, getLiveEvents, getSystemStatus } from "@/lib/openclaw/connector";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [controlState, status, liveEvents] = await Promise.all([
    getControlState(),
    getSystemStatus(),
    getLiveEvents(),
  ]);

  return (
    <ControlStateProvider initialState={controlState}>
      <ActionNoticeProvider>
        <div className="min-h-screen p-4">
          <div className="mx-auto flex max-w-[1880px] gap-4">
            <Sidebar status={status} />
            <div className="min-w-0 flex-1 space-y-4">
              <TopBar />
              <main className="space-y-6">{children}</main>
            </div>
            <LiveActivityPanel initialEvents={liveEvents} />
          </div>
        </div>
      </ActionNoticeProvider>
    </ControlStateProvider>
  );
}

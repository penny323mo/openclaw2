export const DASHBOARD_DISPLAY_MODE_COOKIE = "openclaw-display-mode";
export const DEFAULT_DASHBOARD_DISPLAY_MODE = "lite";

export type DashboardDisplayMode = "lite" | "dev";

export function normalizeDashboardDisplayMode(value: string | null | undefined): DashboardDisplayMode {
  return value === "dev" ? "dev" : "lite";
}

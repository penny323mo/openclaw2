import { cookies } from "next/headers";
import {
  DASHBOARD_DISPLAY_MODE_COOKIE,
  DEFAULT_DASHBOARD_DISPLAY_MODE,
  normalizeDashboardDisplayMode,
} from "@/lib/dashboard/display-mode";

export async function getCurrentDashboardDisplayMode() {
  const cookieStore = await cookies();
  return normalizeDashboardDisplayMode(
    cookieStore.get(DASHBOARD_DISPLAY_MODE_COOKIE)?.value ?? DEFAULT_DASHBOARD_DISPLAY_MODE,
  );
}

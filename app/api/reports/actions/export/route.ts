import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api/http";
import { exportActionHistoryReport } from "@/lib/openclaw/connector";
import type { ActionStatus, ControlMode } from "@/lib/types/openclaw";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") === "json" ? "json" : "md";
    const locale = searchParams.get("locale") ?? undefined;
    const body = await exportActionHistoryReport(
      format,
      {
        action: searchParams.get("action") ?? undefined,
        status: (searchParams.get("status") as ActionStatus | null) ?? "",
        target: searchParams.get("target") ?? undefined,
        controlMode: (searchParams.get("controlMode") as ControlMode | null) ?? "",
        since: searchParams.get("since") ?? undefined,
      },
      locale,
    );

    return new NextResponse(body, {
      headers: {
        "Content-Type": format === "json" ? "application/json; charset=utf-8" : "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="openclaw-action-history.${format === "json" ? "json" : "md"}"`,
      },
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}

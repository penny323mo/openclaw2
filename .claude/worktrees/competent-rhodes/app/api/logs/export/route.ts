import { NextRequest, NextResponse } from "next/server";
import { exportLogs } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const severity = searchParams.get("severity") ?? undefined;
    const source = searchParams.get("source") ?? undefined;
    const agent = searchParams.get("agent") ?? undefined;
    const query = searchParams.get("query") ?? undefined;
    const csv = await exportLogs({ severity, source, agent, query });
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="openclaw-logs.csv"',
      },
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}

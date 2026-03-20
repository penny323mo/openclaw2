import { NextRequest, NextResponse } from "next/server";
import { getLogs } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const severity = searchParams.get("severity") ?? undefined;
    const source = searchParams.get("source") ?? undefined;
    const agent = searchParams.get("agent") ?? undefined;
    const query = searchParams.get("query") ?? undefined;
    return NextResponse.json(await getLogs({ severity, source, agent, query }));
  } catch (error) {
    return jsonError(error, 500);
  }
}

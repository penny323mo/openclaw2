import { NextRequest, NextResponse } from "next/server";
import { removeSchedulerJob, runJobNow, toggleJob } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = (await request.json()) as { action: string; enabled?: boolean; _uiSource?: string };
    const { id } = await params;
    const uiSource = typeof body._uiSource === "string" ? body._uiSource : undefined;
    if (body.action === "run") {
      return NextResponse.json(await runJobNow(id, uiSource));
    }
    if (body.action === "toggle") {
      return NextResponse.json(await toggleJob(id, Boolean(body.enabled), uiSource));
    }
    if (body.action === "remove") {
      return NextResponse.json(await removeSchedulerJob(id, uiSource));
    }
    return jsonError("Unsupported schedule action", 400);
  } catch (error) {
    return jsonError(error, 400);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { runJobNow, toggleJob } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = (await request.json()) as { action: string; enabled?: boolean };
    const { id } = await params;
    if (body.action === "run") {
      return NextResponse.json(await runJobNow(id));
    }
    if (body.action === "toggle") {
      return NextResponse.json(await toggleJob(id, Boolean(body.enabled)));
    }
    return jsonError("Unsupported schedule action", 400);
  } catch (error) {
    return jsonError(error, 400);
  }
}

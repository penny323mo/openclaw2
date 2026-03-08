import { NextRequest, NextResponse } from "next/server";
import { assignTask, killTask, rerunTask, updateTaskStatus } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";
import type { TaskStatus } from "@/lib/types/openclaw";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = (await request.json()) as {
      action: string;
      status?: TaskStatus;
      agentId?: string;
    };
    const { id } = await params;
    if (body.action === "status" && body.status) {
      return NextResponse.json(await updateTaskStatus(id, body.status));
    }
    if (body.action === "assign") {
      return NextResponse.json(await assignTask(id, body.agentId ?? ""));
    }
    if (body.action === "rerun") {
      return NextResponse.json(await rerunTask(id));
    }
    if (body.action === "kill") {
      return NextResponse.json(await killTask(id));
    }
    return jsonError("Unsupported task action", 400);
  } catch (error) {
    return jsonError(error, 400);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import { assignTask, backgroundExecuteTask, dispatchTaskQueued, getTaskById, killTask, recoverTask, rerunTask, updateTaskStatus } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";
import type { TaskStatus } from "@/lib/types/openclaw";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = (await request.json()) as {
      action: string;
      status?: TaskStatus;
      agentId?: string;
      _uiSource?: string;
    };
    const { id } = await params;
    const uiSource = typeof body._uiSource === "string" ? body._uiSource : undefined;
    if (body.action === "status" && body.status) {
      return NextResponse.json(await updateTaskStatus(id, body.status, uiSource));
    }
    if (body.action === "assign") {
      return NextResponse.json(await assignTask(id, body.agentId ?? "", uiSource));
    }
    if (body.action === "rerun") {
      const rerunResult = await rerunTask(id, uiSource);
      // Auto-dispatch to assigned agent if one is set
      if (rerunResult.ok) {
        const task = await getTaskById(id);
        if (task?.assigned_agent) {
          const queueResult = await dispatchTaskQueued(id, uiSource);
          if (queueResult.ok && (queueResult as { status?: string }).status !== "blocked") {
            after(async () => { await backgroundExecuteTask(id); });
          }
          return NextResponse.json(queueResult);
        }
      }
      return NextResponse.json(rerunResult);
    }
    if (body.action === "dispatch") {
      const queueResult = await dispatchTaskQueued(id, uiSource);
      if (queueResult.ok && (queueResult as { status?: string }).status !== "blocked") {
        after(async () => { await backgroundExecuteTask(id); });
      }
      return NextResponse.json(queueResult);
    }
    if (body.action === "kill") {
      return NextResponse.json(await killTask(id, uiSource));
    }
    if (body.action === "recover") {
      return NextResponse.json(await recoverTask(id, uiSource));
    }
    return jsonError("Unsupported task action", 400);
  } catch (error) {
    return jsonError(error, 400);
  }
}

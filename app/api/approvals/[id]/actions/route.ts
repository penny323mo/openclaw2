import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import { approveRequest, backgroundExecuteTask, dispatchTaskQueued, getTaskById, rejectRequest } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";
import type { Approval } from "@/lib/types/openclaw";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = (await request.json()) as { action: string; _uiSource?: string };
    const { id } = await params;
    const uiSource = typeof body._uiSource === "string" ? body._uiSource : undefined;
    if (body.action === "approve") {
      const approvalResult = await approveRequest(id, uiSource);
      // Auto-dispatch to assigned agent if the linked task has one
      if (approvalResult.ok && approvalResult.data) {
        const approval = approvalResult.data as Approval;
        if (approval.task_id) {
          const task = await getTaskById(approval.task_id);
          if (task?.assigned_agent) {
            const queueResult = await dispatchTaskQueued(approval.task_id, uiSource);
            if (queueResult.ok && (queueResult as { status?: string }).status !== "blocked") {
              after(async () => { await backgroundExecuteTask(approval.task_id!); });
            }
            return NextResponse.json(queueResult);
          }
        }
      }
      return NextResponse.json(approvalResult);
    }
    if (body.action === "reject") {
      return NextResponse.json(await rejectRequest(id, uiSource));
    }
    return jsonError("Unsupported approval action", 400);
  } catch (error) {
    return jsonError(error, 400);
  }
}

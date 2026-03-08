import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api/http";
import { runRecoveryAction } from "@/lib/openclaw/connector";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = (await request.json()) as {
      action: string;
      taskId?: string;
      scheduleId?: string;
      agentId?: string;
      enabled?: boolean;
    };
    const { id } = await params;
    return NextResponse.json(await runRecoveryAction(id, body.action, body));
  } catch (error) {
    return jsonError(error, 400);
  }
}

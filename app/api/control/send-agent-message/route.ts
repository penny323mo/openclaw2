import { NextRequest, NextResponse } from "next/server";
import { sendAgentMessage } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { agentId?: string; message?: string; _uiSource?: string };
    const agentId = typeof body.agentId === "string" ? body.agentId.trim() : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const uiSource = typeof body._uiSource === "string" ? body._uiSource : undefined;
    if (!agentId) {
      return jsonError("agentId is required", 400);
    }
    if (!message) {
      return jsonError("message is required", 400);
    }
    return NextResponse.json(await sendAgentMessage(agentId, message, uiSource));
  } catch (error) {
    return jsonError(error, 400);
  }
}

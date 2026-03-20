import { NextRequest, NextResponse } from "next/server";
import { broadcastAgentMessage } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function POST(request: NextRequest) {
  const body = (await request.json()) as {
    agentIds?: unknown;
    message?: string;
    _uiSource?: string;
  };

  const agentIds = Array.isArray(body.agentIds)
    ? body.agentIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0).map((id) => id.trim())
    : [];
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const uiSource = typeof body._uiSource === "string" ? body._uiSource : undefined;

  if (agentIds.length === 0) return jsonError("agentIds must be a non-empty array of strings", 400);
  if (!message) return jsonError("message is required", 400);

  return NextResponse.json(await broadcastAgentMessage(agentIds, message, uiSource));
}

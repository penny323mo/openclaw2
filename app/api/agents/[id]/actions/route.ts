import { NextRequest, NextResponse } from "next/server";
import { pauseAgent, pingAgent } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = (await request.json()) as { action: string };
    const { id } = await params;
    if (body.action === "ping") {
      return NextResponse.json(await pingAgent(id));
    }
    if (body.action === "pause") {
      return NextResponse.json(await pauseAgent(id));
    }
    return jsonError("Unsupported action", 400);
  } catch (error) {
    return jsonError(error, 400);
  }
}

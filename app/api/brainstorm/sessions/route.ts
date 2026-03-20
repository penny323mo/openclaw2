import { after } from "next/server";
import { NextResponse } from "next/server";
import {
  getBrainstormSessions,
  createBrainstormSession,
  runBrainstormSession,
} from "@/lib/openclaw/brainstorm";

export async function GET() {
  try {
    const sessions = getBrainstormSessions();
    return NextResponse.json({ sessions });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load sessions.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const { topic, mode, agentIds, maxRounds } = body as {
      topic?: unknown;
      mode?: unknown;
      agentIds?: unknown;
      maxRounds?: unknown;
    };

    if (typeof topic !== "string" || !topic.trim()) {
      return NextResponse.json({ error: "topic is required." }, { status: 400 });
    }
    if (mode !== "single" && mode !== "multi") {
      return NextResponse.json({ error: "mode must be 'single' or 'multi'." }, { status: 400 });
    }
    if (!Array.isArray(agentIds) || agentIds.length === 0) {
      return NextResponse.json({ error: "agentIds must be a non-empty array." }, { status: 400 });
    }
    const rounds = typeof maxRounds === "number" && maxRounds > 0 ? Math.min(maxRounds, 10) : 3;

    const sessionId = createBrainstormSession(topic.trim(), mode, agentIds as string[], rounds);

    after(async () => {
      await runBrainstormSession(sessionId);
    });

    return NextResponse.json({ ok: true, sessionId });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create session.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

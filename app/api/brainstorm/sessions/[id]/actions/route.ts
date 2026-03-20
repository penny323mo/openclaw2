import { NextResponse } from "next/server";
import { stopBrainstormSession } from "@/lib/openclaw/brainstorm";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await request.json().catch(() => null);
    const action = body && typeof body === "object" ? (body as { action?: unknown }).action : null;

    if (action === "stop") {
      const stopped = stopBrainstormSession(id, "Stopped by operator.");
      if (!stopped) {
        return NextResponse.json({ error: "Session cannot be stopped in its current state." }, { status: 409 });
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: `Unknown action: ${String(action)}` }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Action failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

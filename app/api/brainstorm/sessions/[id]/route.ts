import { NextResponse } from "next/server";
import { getBrainstormSessionDetail } from "@/lib/openclaw/brainstorm";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const detail = getBrainstormSessionDetail(id);
    if (!detail) {
      return NextResponse.json({ error: "Session not found." }, { status: 404 });
    }
    return NextResponse.json({ session: detail });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load session.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

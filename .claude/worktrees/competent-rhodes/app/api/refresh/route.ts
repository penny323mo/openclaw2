import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api/http";
import { refreshSnapshot } from "@/lib/openclaw/connector";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { scope?: string };
    const scope = body.scope?.trim();
    if (!scope) {
      return jsonError("Missing refresh scope.", 400);
    }

    const snapshot = await refreshSnapshot(scope);
    return NextResponse.json({
      ok: true,
      scope,
      refreshedAt: snapshot.meta.updatedAt,
      snapshotState: snapshot.diagnostics?.snapshotState ?? null,
    });
  } catch (error) {
    return jsonError(error, 400);
  }
}

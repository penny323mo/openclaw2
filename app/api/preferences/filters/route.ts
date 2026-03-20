import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api/http";
import { getLastUsedFilters, setLastUsedFilters } from "@/lib/openclaw/connector";
import type { SavedFilterRecord, SavedFilterScope } from "@/lib/types/openclaw";

export async function GET(request: NextRequest) {
  try {
    const scope = request.nextUrl.searchParams.get("scope") as SavedFilterScope | null;
    if (scope !== "incidents" && scope !== "actions") {
      return jsonError("Unsupported filter scope.", 400);
    }
    return NextResponse.json(await getLastUsedFilters(scope));
  } catch (error) {
    return jsonError(error, 400);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { scope: SavedFilterScope; filters: SavedFilterRecord };
    if (body.scope !== "incidents" && body.scope !== "actions") {
      return jsonError("Unsupported filter scope.", 400);
    }
    return NextResponse.json({
      ok: true,
      scope: body.scope,
      filters: await setLastUsedFilters(body.scope, body.filters ?? {}),
    });
  } catch (error) {
    return jsonError(error, 400);
  }
}

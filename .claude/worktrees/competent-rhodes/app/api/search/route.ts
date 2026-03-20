import { NextRequest, NextResponse } from "next/server";
import { searchWorkspace } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? "";
    return NextResponse.json({ results: await searchWorkspace(q) });
  } catch (error) {
    return jsonError(error, 500);
  }
}

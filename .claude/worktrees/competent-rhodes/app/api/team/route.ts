import { NextResponse } from "next/server";
import { getTeam } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET() {
  try {
    return NextResponse.json(await getTeam());
  } catch (error) {
    return jsonError(error, 500);
  }
}

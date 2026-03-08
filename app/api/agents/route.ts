import { NextResponse } from "next/server";
import { getAgents } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET() {
  try {
    return NextResponse.json(await getAgents());
  } catch (error) {
    return jsonError(error, 500);
  }
}

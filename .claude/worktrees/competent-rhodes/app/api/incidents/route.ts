import { NextResponse } from "next/server";
import { getIncidents } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET() {
  try {
    return NextResponse.json(await getIncidents());
  } catch (error) {
    return jsonError(error, 500);
  }
}

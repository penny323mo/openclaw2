import { NextResponse } from "next/server";
import { getSystemStatus } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET() {
  try {
    return NextResponse.json(await getSystemStatus());
  } catch (error) {
    return jsonError(error, 500);
  }
}

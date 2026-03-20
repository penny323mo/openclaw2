import { NextResponse } from "next/server";
import { getSchedules } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET() {
  try {
    return NextResponse.json(await getSchedules());
  } catch (error) {
    return jsonError(error, 500);
  }
}

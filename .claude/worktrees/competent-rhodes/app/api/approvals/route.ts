import { NextResponse } from "next/server";
import { getApprovals } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET() {
  try {
    return NextResponse.json(await getApprovals());
  } catch (error) {
    return jsonError(error, 500);
  }
}

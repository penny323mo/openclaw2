import { NextResponse } from "next/server";
import { pauseSystem } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function POST() {
  try {
    return NextResponse.json(await pauseSystem());
  } catch (error) {
    return jsonError(error, 400);
  }
}

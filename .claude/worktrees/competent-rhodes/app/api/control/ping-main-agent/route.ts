import { NextResponse } from "next/server";
import { pingAgent } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function POST() {
  try {
    return NextResponse.json(await pingAgent("main"));
  } catch (error) {
    return jsonError(error, 400);
  }
}

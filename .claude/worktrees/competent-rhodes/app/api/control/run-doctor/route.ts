import { NextResponse } from "next/server";
import { runDoctor } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function POST() {
  try {
    return NextResponse.json(await runDoctor());
  } catch (error) {
    return jsonError(error, 400);
  }
}

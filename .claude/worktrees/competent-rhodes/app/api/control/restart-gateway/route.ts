import { NextResponse } from "next/server";
import { restartGateway } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function POST() {
  try {
    return NextResponse.json(await restartGateway());
  } catch (error) {
    return jsonError(error, 400);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getControlState, setControlState } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET() {
  try {
    return NextResponse.json(await getControlState());
  } catch (error) {
    return jsonError(error, 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, boolean>;
    return NextResponse.json(await setControlState(body));
  } catch (error) {
    return jsonError(error, 400);
  }
}

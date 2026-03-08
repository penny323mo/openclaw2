import { NextRequest, NextResponse } from "next/server";
import { approveRequest, rejectRequest } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = (await request.json()) as { action: string };
    const { id } = await params;
    if (body.action === "approve") {
      return NextResponse.json(await approveRequest(id));
    }
    if (body.action === "reject") {
      return NextResponse.json(await rejectRequest(id));
    }
    return jsonError("Unsupported approval action", 400);
  } catch (error) {
    return jsonError(error, 400);
  }
}

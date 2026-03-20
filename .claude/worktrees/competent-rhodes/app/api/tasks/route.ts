import { NextRequest, NextResponse } from "next/server";
import { createTask, getTasks } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET() {
  try {
    return NextResponse.json(await getTasks());
  } catch (error) {
    return jsonError(error, 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      title: string;
      description: string;
      assignedAgent?: string;
      priority: number;
      riskLevel: "low" | "medium" | "high" | "critical";
      projectId?: string;
    };
    return NextResponse.json(await createTask(body));
  } catch (error) {
    return jsonError(error, 400);
  }
}

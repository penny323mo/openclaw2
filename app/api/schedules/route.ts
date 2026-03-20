import { NextResponse } from "next/server";
import { createSchedulerJob, getSchedules } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET() {
  try {
    return NextResponse.json(await getSchedules());
  } catch (error) {
    return jsonError(error, 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name: string;
      agentId: string;
      scheduleKind: "cron" | "interval";
      scheduleValue: string;
      payloadMode: "system-event" | "agent-message";
      payload: string;
      description?: string;
      disabled?: boolean;
    };
    return NextResponse.json(await createSchedulerJob(body));
  } catch (error) {
    return jsonError(error, 400);
  }
}

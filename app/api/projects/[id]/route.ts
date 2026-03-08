import { NextResponse } from "next/server";
import { getProjectById, getProjectTasks } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return NextResponse.json({
      project: await getProjectById(id),
      tasks: await getProjectTasks(id),
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}

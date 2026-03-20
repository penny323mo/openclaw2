import { NextResponse } from "next/server";
import { getProjects } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET() {
  try {
    return NextResponse.json(await getProjects());
  } catch (error) {
    return jsonError(error, 500);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getMemoryFiles, readMemoryFile } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const selected = searchParams.get("selected");
    return NextResponse.json({
      files: await getMemoryFiles(),
      preview: selected ? await readMemoryFile(selected) : null,
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}

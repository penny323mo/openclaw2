import { NextRequest, NextResponse } from "next/server";
import { getDocs, readDoc } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const selected = searchParams.get("selected");
    return NextResponse.json({
      docs: await getDocs(),
      preview: selected ? await readDoc(selected) : null,
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}

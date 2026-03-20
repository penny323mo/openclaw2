import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api/http";
import { getIncidentHandoffSummary } from "@/lib/openclaw/connector";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const locale = searchParams.get("locale") ?? undefined;
    const variant = searchParams.get("variant") === "full" ? "full" : "short";
    const summary = await getIncidentHandoffSummary(id, { locale, variant });
    return new NextResponse(summary.markdown, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
      },
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}

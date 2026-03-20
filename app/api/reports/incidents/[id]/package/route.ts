import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api/http";
import { exportIncidentPackage } from "@/lib/openclaw/connector";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") === "json" ? "json" : "md";
    const locale = searchParams.get("locale") ?? undefined;
    const body = await exportIncidentPackage(format, { incidentId: id, locale, scope: "single" });
    return new NextResponse(body, {
      headers: {
        "Content-Type": format === "json" ? "application/json; charset=utf-8" : "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="openclaw-incident-${id}-package.${format === "json" ? "json" : "md"}"`,
      },
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}

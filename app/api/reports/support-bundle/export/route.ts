import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api/http";
import { exportSupportBundle } from "@/lib/openclaw/connector";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") === "json" ? "json" : "md";
    const locale = searchParams.get("locale") ?? undefined;
    const body = await exportSupportBundle(format, locale);

    return new NextResponse(body, {
      headers: {
        "Content-Type": format === "json" ? "application/json; charset=utf-8" : "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="openclaw-support-bundle.${format === "json" ? "json" : "md"}"`,
      },
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}

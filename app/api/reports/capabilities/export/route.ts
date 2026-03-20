import { NextRequest, NextResponse } from "next/server";
import { exportControlCapabilities } from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function GET(request: NextRequest) {
  try {
    const format = request.nextUrl.searchParams.get("format") === "json" ? "json" : "md";
    const locale = request.nextUrl.searchParams.get("locale") ?? undefined;
    const content = await exportControlCapabilities(format, locale);
    return new NextResponse(content, {
      status: 200,
      headers: {
        "Content-Type": format === "json" ? "application/json; charset=utf-8" : "text/markdown; charset=utf-8",
      },
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}

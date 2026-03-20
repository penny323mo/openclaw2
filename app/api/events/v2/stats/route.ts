// ---------------------------------------------------------------------------
// GET /api/events/v2/stats
//
// Returns lightweight in-process observability counters for the /api/events/v2
// SSE stream. State resets on process restart — these are diagnostic values
// only, not durable metrics.
//
// Fields:
//   activeConnections  — SSE connections currently open
//   totalOpened        — cumulative opens since process start
//   totalClosed        — cumulative closes since process start
//   totalFrames        — total frames emitted across all connections
//   framesByType       — per-event-type frame counts
//   lastEmitAt         — Unix ms of most recent frame emit (null if none)
//   lastSeq            — current value of the monotonic seq counter
// ---------------------------------------------------------------------------

import { NextResponse } from "next/server";
import { sseV2Obs } from "@/lib/dashboard/sse-v2-obs";

export async function GET() {
  return NextResponse.json({
    activeConnections: sseV2Obs.activeConnections,
    totalOpened: sseV2Obs.totalOpened,
    totalClosed: sseV2Obs.totalClosed,
    totalFrames: sseV2Obs.totalFrames,
    framesByType: { ...sseV2Obs.framesByType },
    lastEmitAt: sseV2Obs.lastEmitAt,
    lastSeq: sseV2Obs.seq,
  });
}

// ---------------------------------------------------------------------------
// LEGACY TOMBSTONE — /api/events (v1) is retired.
//
// This endpoint now returns 410 Gone so any remaining legacy consumers receive
// an explicit signal rather than silently consuming stale template heartbeats.
//
// The live dashboard SSE path is /api/events/v2:
//   • named event frames (metric_tick, snapshot_delta, audit_append)
//   • snapshot diffing with monotonic seq tracking
//   • consumed by components/dashboard/snapshot-store-provider.tsx
//
// The only former consumer (components/dashboard/live-activity-panel.tsx)
// was confirmed orphan (never rendered in the main project layout) and has
// been removed. Do not add new consumers here — use /api/events/v2.
// ---------------------------------------------------------------------------

export async function GET() {
  return new Response(
    JSON.stringify({
      error: "gone",
      message:
        "The /api/events v1 SSE endpoint is retired. Use /api/events/v2 for the live snapshot stream.",
      successor: "/api/events/v2",
    }),
    {
      status: 410,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    },
  );
}

// ---------------------------------------------------------------------------
// In-process observability for /api/events/v2
//
// Module-level state — resets on process restart. This is diagnostic state
// only; it is not persisted and carries no SLA guarantees.
//
// Consumed by:
//   • app/api/events/v2/route.ts  — increments counters on emit / open / close
//   • app/api/events/v2/stats/route.ts — reads counters for diagnostic GETs
// ---------------------------------------------------------------------------

export const sseV2Obs = {
  /** Number of SSE connections currently open. */
  activeConnections: 0,
  /** Cumulative SSE connections opened since process start. */
  totalOpened: 0,
  /** Cumulative SSE connections closed since process start. */
  totalClosed: 0,
  /** Total frames emitted across all connections. */
  totalFrames: 0,
  /** Per-event-type frame counts. */
  framesByType: {} as Record<string, number>,
  /** Unix ms timestamp of the most recent frame emit, or null if none yet. */
  lastEmitAt: null as number | null,
  /** Monotonic sequence counter (shared across connections, per-process). */
  seq: 0,
};

/** Increment seq and return the new value. */
export function obsNextSeq(): number {
  sseV2Obs.seq += 1;
  return sseV2Obs.seq;
}

/** Record one emitted frame of the given SSE event type. */
export function obsTrackEmit(eventType: string): void {
  sseV2Obs.totalFrames += 1;
  sseV2Obs.framesByType[eventType] = (sseV2Obs.framesByType[eventType] ?? 0) + 1;
  sseV2Obs.lastEmitAt = Date.now();
}

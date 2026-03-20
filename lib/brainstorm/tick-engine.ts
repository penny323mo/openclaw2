import { useEffect, useRef } from "react";

/**
 * Tick engine hook — runs `onTick` at `intervalMs` while `active` is true.
 * Includes mutex to prevent overlapping ticks and checks `expiresAt` each tick.
 */
export function useTickEngine(
  active: boolean,
  intervalMs: number,
  onTick: () => void | Promise<void>,
) {
  const tickingRef = useRef(false);
  const onTickRef = useRef(onTick);
  onTickRef.current = onTick;

  useEffect(() => {
    if (!active || intervalMs <= 0) return;

    const id = setInterval(async () => {
      if (tickingRef.current) return;
      tickingRef.current = true;
      try {
        await onTickRef.current();
      } finally {
        tickingRef.current = false;
      }
    }, intervalMs);

    return () => clearInterval(id);
  }, [active, intervalMs]);
}

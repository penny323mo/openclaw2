"use client";

import { useEffect, useRef } from "react";
import type { SavedFilterRecord, SavedFilterScope } from "@/lib/types/openclaw";

export function FilterPersistenceBeacon({
  scope,
  filters,
  enabled,
}: {
  scope: SavedFilterScope;
  filters: SavedFilterRecord;
  enabled: boolean;
}) {
  const lastPayloadRef = useRef("");
  const payload = JSON.stringify({ scope, filters });

  useEffect(() => {
    if (!enabled || payload === lastPayloadRef.current) {
      return;
    }
    lastPayloadRef.current = payload;
    void fetch("/api/preferences/filters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
    }).catch(() => {
      // Best-effort preference persistence should not block the page.
    });
  }, [enabled, payload]);

  return null;
}

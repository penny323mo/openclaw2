"use client";

import {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useRef,
  type Dispatch,
} from "react";
import { useEffectEvent } from "react";
import {
  createInitialState,
  snapshotReducer,
  type SnapshotStoreState,
  type SSEv2AuditAppendPayload,
  type SSEv2DeltaPayload,
  type SSEv2MetricPayload,
  type StoreAction,
} from "@/lib/dashboard/snapshot-store";
import type { Agent, Approval, AuditEvent, EventLog, Incident, Task } from "@/lib/types/openclaw";

// ---------------------------------------------------------------------------
// Hydration input — the shape pages pass to trigger HYDRATE dispatches
// ---------------------------------------------------------------------------

export type SnapshotHydrationData = {
  tasks?: Task[];
  agents?: Agent[];
  incidents?: Incident[];
  approvals?: Approval[];
  events?: EventLog[];
  audit?: AuditEvent[];
};

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

const StoreStateContext = createContext<SnapshotStoreState | null>(null);
const StoreDispatchContext = createContext<Dispatch<StoreAction> | null>(null);

// ---------------------------------------------------------------------------
// SSE v2 payload guards
// ---------------------------------------------------------------------------

function isDeltaPayload(v: unknown): v is SSEv2DeltaPayload {
  return (
    typeof v === "object" &&
    v !== null &&
    (v as Record<string, unknown>).event === "snapshot_delta" &&
    typeof (v as Record<string, unknown>).seq === "number"
  );
}

function isMetricPayload(v: unknown): v is SSEv2MetricPayload {
  return (
    typeof v === "object" &&
    v !== null &&
    (v as Record<string, unknown>).event === "metric_tick" &&
    typeof (v as Record<string, unknown>).seq === "number"
  );
}

function isAuditAppendPayload(v: unknown): v is SSEv2AuditAppendPayload {
  return (
    typeof v === "object" &&
    v !== null &&
    (v as Record<string, unknown>).event === "audit_append" &&
    Array.isArray((v as Record<string, unknown>).events)
  );
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function SnapshotStoreProvider({
  hydration,
  children,
}: {
  hydration?: SnapshotHydrationData;
  children: React.ReactNode;
}) {
  const [state, dispatch] = useReducer(snapshotReducer, undefined, createInitialState);
  const expectedSeqRef = useRef(0);

  // Hydrate on mount (or when hydration data identity changes)
  useEffect(() => {
    if (!hydration) return;
    if (hydration.tasks) {
      dispatch({ type: "HYDRATE", module: "tasks", data: hydration.tasks });
    }
    if (hydration.agents) {
      dispatch({ type: "HYDRATE", module: "agents", data: hydration.agents });
    }
    if (hydration.incidents) {
      dispatch({ type: "HYDRATE", module: "incidents", data: hydration.incidents });
    }
    if (hydration.approvals) {
      dispatch({ type: "HYDRATE", module: "approvals", data: hydration.approvals });
    }
    if (hydration.audit) {
      dispatch({ type: "HYDRATE_AUDIT", events: hydration.audit });
    }
    if (hydration.events) {
      dispatch({ type: "HYDRATE", module: "events", data: hydration.events });
    }
  }, [hydration]);

  // SSE v2 listener — stable callback via useEffectEvent
  const handleSSEMessage = useEffectEvent((event: MessageEvent) => {
    let payload: unknown;
    try {
      payload = JSON.parse(event.data as string);
    } catch {
      return;
    }

    if (isDeltaPayload(payload)) {
      dispatch({ type: "DELTA_RECEIVED" });

      // Seq gap detection
      if (expectedSeqRef.current > 0 && payload.seq > expectedSeqRef.current + 1) {
        // Gap detected — mark full sync needed
        dispatch({ type: "FULL_SYNC", seq: payload.seq });
        expectedSeqRef.current = payload.seq;
        return;
      }
      expectedSeqRef.current = payload.seq;

      if (payload.action === "patch" && payload.fields) {
        dispatch({
          type: "PATCH",
          module: payload.module,
          entityId: payload.entityId,
          fields: payload.fields,
        });
      } else if (payload.action === "remove") {
        dispatch({
          type: "REMOVE",
          module: payload.module,
          entityId: payload.entityId,
        });
      }
    } else if (isAuditAppendPayload(payload)) {
      dispatch({ type: "DELTA_RECEIVED" });
      expectedSeqRef.current = payload.seq;
      dispatch({ type: "AUDIT_APPEND", events: payload.events });
    } else if (isMetricPayload(payload)) {
      dispatch({ type: "DELTA_RECEIVED" });
      expectedSeqRef.current = payload.seq;
      for (const [key, value] of Object.entries(payload.metrics)) {
        dispatch({
          type: "METRIC_TICK",
          key,
          value,
          ts: payload.ts,
        });
      }
    }
  });

  // Connect to SSE v2 stream
  useEffect(() => {
    const es = new EventSource("/api/events/v2");

    es.onopen = () => {
      dispatch({ type: "SSE_STATUS", status: "open" });
    };
    es.onerror = () => {
      // EventSource auto-reconnects; mark error so UI can show degraded state
      dispatch({ type: "SSE_STATUS", status: es.readyState === EventSource.CLOSED ? "closed" : "error" });
    };

    // Listen to named events
    es.addEventListener("snapshot_delta", handleSSEMessage);
    es.addEventListener("audit_append", handleSSEMessage);
    es.addEventListener("metric_tick", handleSSEMessage);

    return () => {
      es.close();
      dispatch({ type: "SSE_STATUS", status: "closed" });
    };
  }, []);

  return (
    <StoreStateContext.Provider value={state}>
      <StoreDispatchContext.Provider value={dispatch}>
        {children}
      </StoreDispatchContext.Provider>
    </StoreStateContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

export function useSnapshotStore(): SnapshotStoreState {
  const ctx = useContext(StoreStateContext);
  if (!ctx) {
    throw new Error("useSnapshotStore must be used within SnapshotStoreProvider");
  }
  return ctx;
}

export function useSnapshotDispatch(): Dispatch<StoreAction> {
  const ctx = useContext(StoreDispatchContext);
  if (!ctx) {
    throw new Error("useSnapshotDispatch must be used within SnapshotStoreProvider");
  }
  return ctx;
}

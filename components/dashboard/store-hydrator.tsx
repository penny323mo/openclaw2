"use client";

import { useEffect } from "react";
import { useSnapshotDispatch } from "@/components/dashboard/snapshot-store-provider";
import type { SnapshotHydrationData } from "@/components/dashboard/snapshot-store-provider";

/**
 * Thin bridge: server pages render this to seed the Snapshot Store.
 * Renders no visible output.
 */
export function StoreHydrator({ data }: { data: SnapshotHydrationData }) {
  const dispatch = useSnapshotDispatch();

  useEffect(() => {
    if (data.tasks) {
      dispatch({ type: "HYDRATE", module: "tasks", data: data.tasks });
    }
    if (data.agents) {
      dispatch({ type: "HYDRATE", module: "agents", data: data.agents });
    }
    if (data.incidents) {
      dispatch({ type: "HYDRATE", module: "incidents", data: data.incidents });
    }
    if (data.approvals) {
      dispatch({ type: "HYDRATE", module: "approvals", data: data.approvals });
    }
    if (data.audit) {
      dispatch({ type: "HYDRATE_AUDIT", events: data.audit });
    }
    if (data.events) {
      dispatch({ type: "HYDRATE", module: "events", data: data.events });
    }
  }, [data, dispatch]);

  return null;
}

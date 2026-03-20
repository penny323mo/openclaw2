"use client";

import { OfficeConsole } from "@/components/office/office-console";
import type { OfficeSnapshot, SnapshotDiagnostics, TruthMeta } from "@/lib/types/openclaw";

export function LazyOfficeConsole({
  snapshot,
  meta,
  diagnostics,
}: {
  snapshot: OfficeSnapshot;
  meta: TruthMeta;
  diagnostics?: SnapshotDiagnostics;
}) {
  return <OfficeConsole snapshot={snapshot} meta={meta} diagnostics={diagnostics} />;
}

# Performance Notes

## What Was Optimized

- Log parsing now reuses parsed file results until log file size or mtime changes.
- Oversized log files now tail-read only the most recent bytes before parsing, instead of reading the full file into memory on each refresh.
- Incident workflow data is indexed once per cache window and reused by:
  - `/incidents`
  - incident timeline rendering
  - `/api/reports/incidents/export`
- Incident package and handoff exports now reuse connector-side cached bundles for:
  - `/api/reports/incidents/package`
  - `/api/reports/incidents/[id]/package`
  - `/api/incidents/[id]/handoff`
- `/api/refresh` now supports `incidents` scope so incident updates do not require broader refresh invalidation.
- Native discovery now splits:
  - static CLI/help/registry probing
  - runtime gateway/system/cron probing
- Source Truth now reuses a bundled assembly snapshot so `/source-truth` does not restitch registry, probes, native discovery, and capability sections on every render.
- Control capability classification now has a dedicated cached bundle reused by:
  - `/source-truth`
  - `/api/reports/capabilities/export`
  - incident package / handoff control summaries
- Cache diagnostics now read cache metadata directly instead of hydrating every heavy snapshot a second time just to show freshness rails.
- Scheduler manual refresh no longer forces a native discovery refresh on every click.

## Pages And Flows That Benefit

- `/system`
- `/source-truth`
- `/recovery`
- `/actions`
- `/logs`
- `/scheduler`
- `/incidents`
- incident export
- incident package export
- incident handoff summary
- capability export

## Still Relatively Expensive

- cold `/source-truth` refresh because it still fans out across many snapshots and must keep runtime probe freshness honest
- runtime native CLI discovery when local `openclaw` commands are slow
- first log parse after large gateway log changes is cheaper now, but still scales with the size of the retained tail window

## Diagnostics

- cache and freshness diagnostics remain visible in the dashboard rails
- connector-level diagnostics are available via `getCacheDiagnostics()`
- `getPerformanceDiagnostics()` now reports the Phase 9 source-truth bundle reuse, capability bundle reuse, and direct cache-diagnostics optimization set

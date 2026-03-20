# Performance Notes

## What Was Optimized

- Log parsing now reuses parsed file results until log file size or mtime changes.
- Incident workflow data is indexed once per cache window and reused by:
  - `/incidents`
  - incident timeline rendering
  - `/api/reports/incidents/export`
- `/api/refresh` now supports `incidents` scope so incident updates do not require broader refresh invalidation.

## Pages And Flows That Benefit

- `/system`
- `/source-truth`
- `/recovery`
- `/actions`
- `/logs`
- `/scheduler`
- `/incidents`
- incident export

## Still Relatively Expensive

- cold `/source-truth` refresh because it fans out across many snapshots
- native CLI discovery when local `openclaw` commands are slow
- first log parse after file changes on very noisy local logs

## Diagnostics

- cache and freshness diagnostics remain visible in the dashboard rails
- connector-level diagnostics are available via `getCacheDiagnostics()`
- Phase 7 adds `getPerformanceDiagnostics()` for a lightweight summary

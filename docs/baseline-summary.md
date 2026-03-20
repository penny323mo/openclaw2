# Baseline Summary

## Current Locked Baseline

- Version: `0.14.0-beta`
- Phase: `Phase 14`
- Beta baseline marker: `phase-14-beta-baseline`
- Latest handoff: `docs/handoff-phase14.md`

## Relation To Prior Baselines

- `phase-6-baseline`
  - Last git rollback anchor captured before Phase 7 work began.
- `v0.7.0-beta`
  - Last documented git release tag currently present in the repo.
- `docs/handoff-phase13.md`
  - Immediate predecessor handoff that defines the Office coordination baseline that Phase 14 locks in place.

## What Is Considered Stable

- The existing route structure and dashboard shell.
- Connector-backed data flow, cache reuse, source-truth registry, and recovery/action history model.
- Incident packaging and handoff export flows.
- Office as a practical coordination layer over real agent/task/incident/action signals.
- Bilingual English and Traditional Chinese UI labels across the operational shell and Phase 14 additions.
- Report/export routes for ops summary, incidents, incident package, recovery, actions, capabilities, and support bundle.

## What Remains Intentionally Beta

- Office remains a truthful derived coordination snapshot, not a streaming simulation.
- Advanced task lifecycle and approval mutation controls remain intentionally constrained because stronger native surfaces are still unavailable.
- Scheduler edit remains native-discoverable but not productized as a dashboard mutation form.
- The current Phase 14 lock is a documented release marker rather than a newly created git tag.

## What Remains Overlay-Only

- agent pause
- task rerun / kill / assign / status move
- approval decisions
- incident acknowledge / owner / notes / lifecycle transitions / resolve
- pause system
- read-only / safe mode toggles

## Safe For Daily Use

- `/system` for status and control entry
- `/source-truth` for provenance and capability inspection
- `/actions` for audit and control classification
- `/incidents` and incident package / handoff workflows
- `/recovery` for runbook-driven recovery and history
- `/scheduler` for existing safe scheduler controls
- `/logs` for merged operational log review and export
- `/office` for daily coordination, triage, and handoff entry

## Known Limitations

- Agent pause remains overlay-only.
- Task rerun and kill remain overlay-only because no verified native task lifecycle command has been discovered.
- Approval decisions remain dashboard-managed even though native approval policy inspection and replacement hooks exist.
- Scheduler edit remains discoverable natively but is not wired to a dashboard mutation form.
- `system` remains a composite operational view over native, semi-native, and overlay sources.
- Cold `/source-truth` refresh remains the heaviest fan-out path because runtime probes still need fresh evidence.
- Local `next dev` can still surface `ChunkLoadError` on stale chunks until `.next` is cleared and the dev server is restarted.

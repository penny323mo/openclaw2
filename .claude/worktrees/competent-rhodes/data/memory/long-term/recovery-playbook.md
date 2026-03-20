# Recovery Playbook

Tags: runbook, long-term, incidents

## Gateway Recovery

1. Confirm safe mode and approval state.
2. Export logs covering the last 30 minutes.
3. Retry the related task only if the gateway process is healthy.
4. Restart the gateway if worker loop count exceeds threshold.

## Scheduler Recovery

1. Disable the affected schedule.
2. Run doctor.
3. Rerun the related task.
4. Resolve the incident after two clean cycles.

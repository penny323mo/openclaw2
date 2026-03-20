# Support Runbook

## Dashboard Fails To Load

### Symptoms

- browser cannot open `/system`
- server returns 500 for dashboard routes
- smoke verification fails immediately

### Actions

1. Run `npm run build` and capture the first failing stack.
2. Check `/api/system/status` and `/api/reports/support-bundle/export?format=json`.
3. Confirm `data/openclaw.sqlite` exists and is readable.
4. Confirm the expected `~/.openclaw/*` files still exist if real local data is required.
5. Re-run `npm run verify:smoke`.

## ChunkLoadError

### Symptoms

- browser shows `ChunkLoadError`
- old chunk hash returns 404/500 from `/_next/static/chunks/*`

### Actions

1. Stop the dev server.
2. Delete `.next/`.
3. Restart `npm run dev`.
4. Hard refresh the browser.
5. If the problem remains in production build too, run `npm run build` and verify the failing route again.

## Sidebar Becomes Unresponsive

### Symptoms

- sidebar renders but links stop responding
- route transitions leave a click-blocking layer behind

### Actions

1. Verify `/office`, `/system`, `/incidents`, `/actions`, and `/source-truth` still pass smoke.
2. Reload the page once to rule out a stale client chunk.
3. If only dev mode is affected, clear `.next/` and restart `npm run dev`.
4. Inspect recent changes in:
   - `components/dashboard/sidebar.tsx`
   - `components/dashboard/topbar.tsx`
   - `app/(dashboard)/layout.tsx`

## `/source-truth` Is Too Slow

### Symptoms

- `/source-truth` renders eventually but feels cold/heavy
- runtime probes dominate the request

### Actions

1. Export a support bundle and inspect freshness / cache sections.
2. Refresh only the relevant scopes:
   - `POST /api/refresh` with `{ "scope": "source-truth" }`
   - `POST /api/refresh` with `{ "scope": "native-discovery" }`
3. Confirm the heavy path is still reusing:
   - source-truth bundle
   - capability bundle
   - split native discovery static/runtime cache
4. If the latency is external-command bound, treat it as an environment/runtime issue rather than rewriting the page.

## Export Routes Fail

### Symptoms

- `/api/reports/*` returns non-200
- exported markdown/json is empty or obviously incomplete

### Actions

1. Check `/api/reports/support-bundle/export?format=json` first because it summarizes the overall environment.
2. Verify the failing route directly with `curl -I`.
3. Confirm locale handling by trying both default and `locale=zh-Hant`.
4. Confirm the underlying snapshot still works:
   - `/api/system/status`
   - `/api/incidents`
   - `/api/logs`
5. Re-run `npm run verify:smoke`.

## Language Switching Breaks

### Symptoms

- top bar language selector changes cookie but page content does not update
- English / Traditional Chinese labels mismatch after navigation

### Actions

1. Verify the `openclaw-locale` cookie changes as expected.
2. Reload `/office` and `/system` because both routes cover recent bilingual additions.
3. Inspect:
   - `lib/i18n/en.ts`
   - `lib/i18n/zh-Hant.ts`
   - `components/i18n/language-provider.tsx`
4. Re-run smoke, which already checks English and Traditional Chinese route content.

## Office Fails To Render

### Symptoms

- `/office` errors or renders an empty shell
- quick inspect does not open
- coordination counts or pixel scene vanish

### Actions

1. Check `/api/reports/support-bundle/export?format=json` for Office freshness and incident/action counts.
2. Verify `/office` and `/system` in smoke.
3. Refresh the Office snapshot with `POST /api/refresh` and `{ "scope": "office" }`.
4. Inspect:
   - `app/(dashboard)/office/page.tsx`
   - `components/office/*`
   - `lib/openclaw/connector.ts`
5. Confirm the regression is not caused by missing agent/task/incident data in SQLite or `~/.openclaw/logs`.

## Escalation Bundle

When handing the issue to another operator, another AI session, or a bug report, always attach:

- `/api/reports/support-bundle/export?format=md`
- `/api/reports/support-bundle/export?format=json`
- the failing route / command
- whether the issue reproduces in `npm run build` + `npm run verify:smoke`

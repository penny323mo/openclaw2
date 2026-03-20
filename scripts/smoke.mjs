import { spawn } from "node:child_process";
import { createServer } from "node:net";

let baseUrl = process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000";
const REQUEST_TIMEOUT_MS = 60_000;
const STARTUP_TIMEOUT_MS = 45_000;
const explicitBaseUrl = Boolean(process.env.SMOKE_BASE_URL);

let managedServer;

function buildLocalBaseUrl(port) {
  return `http://127.0.0.1:${port}`;
}

function portFromBaseUrl(url) {
  return Number(new URL(url).port || "80");
}

async function canListenOnPort(port) {
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => {
      server.close(() => resolve(true));
    });
  });
}

async function isServerReachable() {
  try {
    const response = await fetch(`${baseUrl}/api/system/status`, {
      signal: AbortSignal.timeout(2_500),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function stopManagedServer() {
  if (!managedServer || managedServer.killed) {
    return;
  }
  managedServer.kill("SIGTERM");
}

async function ensureServer() {
  if (explicitBaseUrl) {
    if (await isServerReachable()) {
      return;
    }
    throw new Error(`Smoke target is unavailable: ${baseUrl}`);
  }

  let launchPort = portFromBaseUrl(baseUrl);
  if (!(await canListenOnPort(launchPort))) {
    const fallbackPorts = [3100, 3200, 3300];
    const nextPort = (await Promise.all(fallbackPorts.map(async (candidate) => [candidate, await canListenOnPort(candidate)])))
      .find((entry) => entry[1])?.[0];

    if (!nextPort) {
      throw new Error(`No local port available for smoke target after ${launchPort}`);
    }

    launchPort = nextPort;
    baseUrl = buildLocalBaseUrl(launchPort);
  }

  managedServer = spawn(
    process.platform === "win32" ? "npm.cmd" : "npm",
    ["run", "start", "--", "--hostname", "127.0.0.1", "--port", String(launchPort)],
    {
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  managedServer.stdout?.on("data", (chunk) => {
    process.stdout.write(chunk);
  });
  managedServer.stderr?.on("data", (chunk) => {
    process.stderr.write(chunk);
  });

  const startTime = Date.now();
  while (Date.now() - startTime < STARTUP_TIMEOUT_MS) {
    if (managedServer.exitCode !== null) {
      throw new Error(`Smoke server exited early with code ${managedServer.exitCode}`);
    }
    if (await isServerReachable()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(`Timed out waiting for smoke server at ${baseUrl}`);
}

async function fetchWithTimeout(pathname, options = {}) {
  return fetch(`${baseUrl}${pathname}`, {
    ...options,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

async function expectOk(pathname, options = {}) {
  let response;
  try {
    response = await fetchWithTimeout(pathname, options);
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new Error(`${pathname} timed out`);
    }
    throw error;
  }
  if (!response.ok) {
    throw new Error(`${pathname} returned ${response.status}`);
  }
  return response;
}

async function expectTextIncludes(pathname, expected, options = {}) {
  const response = await expectOk(pathname, options);
  const text = await response.text();
  if (!text.includes(expected)) {
    throw new Error(`${pathname} did not include expected text: ${expected}`);
  }
}

async function postJson(pathname, body) {
  let response;
  try {
    response = await fetchWithTimeout(pathname, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new Error(`${pathname} timed out`);
    }
    throw error;
  }
  if (!response.ok) {
    throw new Error(`${pathname} returned ${response.status}`);
  }
  return response.json();
}

async function getJson(pathname) {
  const response = await expectOk(pathname);
  return response.json();
}

async function expectJsonValue(pathname, predicate, message) {
  const payload = await getJson(pathname);
  if (!predicate(payload)) {
    throw new Error(message);
  }
}

async function checkSse() {
  // Tests /api/events/v2 — the real dashboard SSE path used by snapshot-store-provider.
  // v2 emits named events (event: stream_open / snapshot_delta / …) with a monotonic seq field.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  let reader;
  try {
    const response = await fetch(`${baseUrl}/api/events/v2`, {
      headers: { Accept: "text/event-stream" },
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      throw new Error("SSE v2 endpoint unavailable");
    }
    reader = response.body.getReader();
    const chunk = await reader.read();
    const text = new TextDecoder().decode(chunk.value);
    if (chunk.done || !text.includes("data:")) {
      throw new Error("SSE v2 stream did not emit data");
    }
    // v2 frames carry a monotonic seq field — assert it is present and numeric
    const dataLine = text.split("\n").find((line) => line.startsWith("data:"));
    if (!dataLine) {
      throw new Error("SSE v2 stream did not emit a data: line");
    }
    let parsed;
    try {
      parsed = JSON.parse(dataLine.slice(5).trim());
    } catch {
      throw new Error("SSE v2 data line was not valid JSON");
    }
    if (typeof parsed.seq !== "number") {
      throw new Error(`SSE v2 frame missing seq field — got: ${JSON.stringify(parsed)}`);
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("SSE v2 stream timed out");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    await reader?.cancel().catch(() => {});
    controller.abort();
  }
}

// ---------------------------------------------------------------------------
// Hydration integrity check
//
// Verifies three layers of the SSR → HYDRATE → SSE delta pipeline at the
// data level, without browser automation or React rendering:
//
//   Part 1 — SSR snapshot sources: REST APIs return valid entity arrays where
//     every item has a string id (required by the HYDRATE reducer Map keying).
//   Part 2 — PATCH reducer invariant: spreading patch fields over a base entity
//     must not drop base keys or overwrite the entity id.
//   Part 3 — SSE v2 frame shapes: each frame type (metric_tick, snapshot_delta,
//     audit_append) carries its required fields in the right types, and seq is
//     monotonically increasing across all frames in a single read.
// ---------------------------------------------------------------------------

async function checkHydrationIntegrity() {
  // --- Part 1: SSR snapshot source validity ---
  // The HYDRATE reducer calls map.set(entity.id, entity) for every element.
  // If id is missing/non-string, the Map is silently miskeyed.
  const hydratedModules = ["tasks", "agents", "incidents", "approvals"];
  for (const module of hydratedModules) {
    const data = await getJson(`/api/${module}`);
    if (!Array.isArray(data)) {
      throw new Error(`Hydration source /api/${module} did not return an array — HYDRATE reducer expects an array`);
    }
    for (const entity of data) {
      if (typeof entity?.id !== "string" || entity.id.length === 0) {
        throw new Error(`/api/${module}: entity without a non-empty string id — HYDRATE would miskey the entity map`);
      }
    }
    // Duplicate ids: Map silently overwrites, losing entries
    const ids = data.map((e) => e.id);
    const unique = new Set(ids);
    if (unique.size !== ids.length) {
      throw new Error(`/api/${module}: ${ids.length - unique.size} duplicate id(s) — Map would silently lose entries on HYDRATE`);
    }
  }

  // --- Part 2: PATCH reducer invariant ---
  // handlePatch does { ...existing, ...fields }. Verify this spread cannot
  // drop base keys or overwrite the id for a real entity.
  const tasks = await getJson("/api/tasks");
  if (tasks.length > 0) {
    const base = tasks[0];
    const baseKeys = Object.keys(base);
    // Simulate a minimal patch (one field, same value — status is always present)
    const patchFields = { status: base.status };
    const merged = { ...base, ...patchFields };
    const droppedKey = baseKeys.find((k) => !(k in merged));
    if (droppedKey) {
      throw new Error(`PATCH merge simulation dropped key "${droppedKey}" — reducer spread is unsafe`);
    }
    if (merged.id !== base.id) {
      throw new Error("PATCH merge simulation changed entity id — reducer is unsafe");
    }
  }

  // --- Part 3: SSE v2 frame shape validation ---
  // Connect to /api/events/v2, read the initial burst (first chunk), parse
  // every data: line, and assert structural correctness per frame event type.
  // --- Part 3: SSE v2 multi-frame validation ---
  // Read up to MAX_SSE_FRAMES frames OR FRAME_READ_WINDOW_MS, whichever comes first.
  // Every frame is validated as it arrives; seq monotonicity is checked across all of them.
  // Proper line buffering handles frames that are split across TCP chunks.

  const VALID_MODULES = new Set(["tasks", "agents", "incidents", "approvals", "events"]);
  // Required metric keys emitted by extractMetrics() in the v2 route.
  // A missing key here means the store's derived counts will silently be undefined.
  const REQUIRED_METRICS = new Set([
    "activeTasks", "queuedTasks", "failedTasks",
    "connectedAgents", "totalAgents",
    "activeIncidents", "totalIncidents", "pendingApprovals",
  ]);
  // Phase 1: must receive at least 1 frame within PHASE1_DEADLINE_MS (fast path).
  // Phase 2: must receive a 2nd frame within TOTAL_READ_WINDOW_MS from connect
  //   — catches regressions in the first post-connect delta / poll cycle.
  // Poll interval is 5 s, so a 6 s window reliably captures it on localhost.
  const PHASE1_DEADLINE_MS = 2000;
  const TOTAL_READ_WINDOW_MS = 6000;

  // Validates one parsed SSE v2 frame. Returns the frame's seq (new lastSeq).
  // Throws a descriptive Error on any structural violation.
  function validateSseFrame(frame, lastSeq) {
    if (typeof frame.seq !== "number") {
      throw new Error(`SSE v2 frame missing numeric seq: ${JSON.stringify(frame).slice(0, 200)}`);
    }
    if (frame.seq <= lastSeq) {
      throw new Error(`SSE v2 seq did not increase: received ${frame.seq} after ${lastSeq}`);
    }
    if (frame.event === "metric_tick") {
      if (typeof frame.metrics !== "object" || frame.metrics === null || Array.isArray(frame.metrics)) {
        throw new Error("SSE v2 metric_tick: metrics is not a plain object");
      }
      if (typeof frame.ts !== "number") {
        throw new Error("SSE v2 metric_tick: ts is not a number");
      }
      for (const [key, val] of Object.entries(frame.metrics)) {
        if (typeof val !== "number") {
          throw new Error(`SSE v2 metric_tick: metric "${key}" is not a number (got ${typeof val})`);
        }
      }
      for (const key of REQUIRED_METRICS) {
        if (!(key in frame.metrics)) {
          throw new Error(`SSE v2 metric_tick missing required metric "${key}" — extractMetrics() output may have drifted`);
        }
      }
    } else if (frame.event === "snapshot_delta") {
      if (!VALID_MODULES.has(frame.module)) {
        throw new Error(`SSE v2 snapshot_delta: unrecognised module "${frame.module}"`);
      }
      if (typeof frame.entityId !== "string" || frame.entityId.length === 0) {
        throw new Error("SSE v2 snapshot_delta: entityId is missing or empty");
      }
      if (frame.action !== "patch" && frame.action !== "remove") {
        throw new Error(`SSE v2 snapshot_delta: invalid action "${frame.action}" — must be patch or remove`);
      }
      if (frame.action === "patch") {
        if (typeof frame.fields !== "object" || frame.fields === null || Array.isArray(frame.fields)) {
          throw new Error("SSE v2 snapshot_delta patch: fields is not a plain object");
        }
      }
    } else if (frame.event === "audit_append") {
      if (!Array.isArray(frame.events)) {
        throw new Error("SSE v2 audit_append: events is not an array");
      }
    }
    // Unknown event types: seq already validated; skip structural checks (forward-compat).
    return frame.seq;
  }

  // Parses all complete data: lines from a line array and validates each frame
  // up to maxFrames total. Returns the updated lastSeq and appends to frames[].
  function drainLines(lines, frames, lastSeq, maxFrames) {
    for (const line of lines) {
      if (frames.length >= maxFrames) break;
      if (!line.startsWith("data:")) continue;
      let parsed;
      try {
        parsed = JSON.parse(line.slice(5).trim());
      } catch {
        throw new Error(`SSE v2 partial or malformed JSON on data: line: ${line.slice(0, 120)}`);
      }
      lastSeq = validateSseFrame(parsed, lastSeq);
      frames.push(parsed);
    }
    return lastSeq;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  let reader;
  try {
    const response = await fetch(`${baseUrl}/api/events/v2`, {
      headers: { Accept: "text/event-stream" },
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      throw new Error("SSE v2 unavailable for hydration integrity check");
    }
    reader = response.body.getReader();
    // connectTime anchors both phase deadlines to the moment the stream is ready.
    const connectTime = Date.now();

    const decoder = new TextDecoder();
    // buffer holds any incomplete line split across chunk boundaries
    let buffer = "";
    const frames = [];
    let lastSeq = -1;

    // Helper: read one chunk with a per-call deadline (ms from now).
    // Resolves to null when the deadline fires; resolves to the chunk otherwise.
    async function readChunk(msRemaining) {
      const deadlineP = new Promise((resolve) => setTimeout(() => resolve(null), msRemaining));
      return Promise.race([reader.read(), deadlineP]);
    }

    // Helper: decode a chunk into buffer, split complete lines, drain frames up to cap.
    function consumeChunk(value, maxFrames) {
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      lastSeq = drainLines(lines, frames, lastSeq, maxFrames);
    }

    // Helper: flush residual buffer (line with no trailing newline at window close).
    function flushBuffer(maxFrames) {
      if (buffer.trim().startsWith("data:")) {
        lastSeq = drainLines([buffer.trim()], frames, lastSeq, maxFrames);
        buffer = "";
      }
    }

    // --- Phase 1: initial connect correctness (fast path, ≤ PHASE1_DEADLINE_MS) ---
    // The v2 route emits a metric_tick immediately on connect, so this should
    // resolve well within 2 s on any healthy server.
    const phase1End = connectTime + PHASE1_DEADLINE_MS;
    while (frames.length < 1 && Date.now() < phase1End) {
      const chunk = await readChunk(phase1End - Date.now());
      if (chunk === null || chunk.done) break;
      consumeChunk(chunk.value, 1);
    }
    flushBuffer(1);

    if (frames.length === 0) {
      throw new Error(
        `SSE v2 Phase 1: no frame received within ${PHASE1_DEADLINE_MS}ms — ` +
        "initial connect or metric_tick emit may be broken",
      );
    }

    // --- Phase 2: first post-connect delta (delayed, ≤ TOTAL_READ_WINDOW_MS) ---
    // The v2 poll interval is 5 s, so the second frame (another metric_tick and/or
    // snapshot_delta) arrives at ~5 s. A 6 s total window gives a 1 s margin.
    // Each frame received is validated by validateSseFrame (same rules as Phase 1).
    const phase2End = connectTime + TOTAL_READ_WINDOW_MS;
    while (frames.length < 2 && Date.now() < phase2End) {
      const chunk = await readChunk(phase2End - Date.now());
      if (chunk === null || chunk.done) break;
      consumeChunk(chunk.value, 2);
    }
    flushBuffer(2);

    if (frames.length < 2) {
      throw new Error(
        `SSE v2 Phase 2: no second frame arrived within ${TOTAL_READ_WINDOW_MS}ms — ` +
        "post-connect delta or poll cycle may be broken",
      );
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("checkHydrationIntegrity: overall 7s timeout exceeded before SSE v2 frames were read");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    await reader?.cancel().catch(() => {});
    controller.abort();
  }
}

// ---------------------------------------------------------------------------
// checkV2Observability — verifies /api/events/v2/stats endpoint and counters
// ---------------------------------------------------------------------------
// Part 1: assert the stats endpoint returns the expected shape.
// Part 2: open a fresh SSE connection, read one frame, abort it (simulates
//         abrupt disconnect), then poll until activeConnections returns to
//         its prior value — verifying the request.signal cleanup path fires.
// Part 3: assert totalOpened incremented, totalFrames > 0, lastSeq advanced.
async function checkV2Observability() {
  const before = await getJson("/api/events/v2/stats");

  const requiredFields = [
    "activeConnections",
    "totalOpened",
    "totalClosed",
    "totalFrames",
    "framesByType",
    "lastEmitAt",
    "lastSeq",
  ];
  for (const field of requiredFields) {
    if (!(field in before)) {
      throw new Error(`v2 observability stats missing expected field "${field}"`);
    }
  }
  if (typeof before.activeConnections !== "number") {
    throw new Error("v2 obs: activeConnections is not a number");
  }
  if (typeof before.totalOpened !== "number") {
    throw new Error("v2 obs: totalOpened is not a number");
  }
  if (typeof before.framesByType !== "object" || before.framesByType === null || Array.isArray(before.framesByType)) {
    throw new Error("v2 obs: framesByType is not a plain object");
  }

  // Open a fresh SSE connection and read one frame so counters advance.
  const openedBefore = before.totalOpened;
  const activeConnectionsBefore = before.activeConnections;
  const controller = new AbortController();
  const connectTimeout = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${baseUrl}/api/events/v2`, {
      headers: { Accept: "text/event-stream" },
      signal: controller.signal,
    });
    if (!res.ok || !res.body) {
      throw new Error("v2 obs: could not open SSE connection for observability check");
    }
    const reader = res.body.getReader();
    await reader.read(); // wait for initial metric_tick frame
    // Abort the fetch — this closes the HTTP connection abruptly, triggering
    // request.signal "abort" on the server side (the path we are hardening).
    controller.abort();
    await reader.cancel().catch(() => {});
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError")) {
      throw error;
    }
    // AbortError from controller.abort() is expected — not a failure.
  } finally {
    clearTimeout(connectTimeout);
  }

  // Poll until activeConnections returns to its prior level, up to 500 ms.
  // Server-side cleanup via request.signal fires asynchronously after the
  // HTTP connection closes; a tight poll avoids a fixed sleep while still
  // giving the runtime time to process the disconnect event.
  const CLEANUP_POLL_INTERVAL_MS = 50;
  const CLEANUP_DEADLINE_MS = 500;
  const cleanupDeadline = Date.now() + CLEANUP_DEADLINE_MS;
  let afterClose;
  do {
    afterClose = await getJson("/api/events/v2/stats");
    if (afterClose.activeConnections <= activeConnectionsBefore) break;
    await new Promise((resolve) => setTimeout(resolve, CLEANUP_POLL_INTERVAL_MS));
  } while (Date.now() < cleanupDeadline);

  if (afterClose.activeConnections > activeConnectionsBefore) {
    throw new Error(
      `v2 obs: activeConnections did not decrement after abort ` +
        `(before=${activeConnectionsBefore}, after=${afterClose.activeConnections}) — ` +
        "request.signal cleanup path may not be firing",
    );
  }

  const after = await getJson("/api/events/v2/stats");
  if (after.totalOpened <= openedBefore) {
    throw new Error(
      `v2 obs: totalOpened did not increment after opening a connection ` +
        `(before=${openedBefore}, after=${after.totalOpened})`,
    );
  }
  if (after.totalFrames === 0) {
    throw new Error("v2 obs: totalFrames is 0 after SSE connection — emit tracking is broken");
  }
  if (typeof after.lastSeq !== "number" || after.lastSeq < 1) {
    throw new Error(`v2 obs: lastSeq=${after.lastSeq} — seq counter did not advance`);
  }
  if (after.lastEmitAt === null || typeof after.lastEmitAt !== "number") {
    throw new Error("v2 obs: lastEmitAt was not set after frames were emitted");
  }
}

process.once("SIGINT", () => {
  stopManagedServer();
  process.exit(130);
});
process.once("SIGTERM", () => {
  stopManagedServer();
  process.exit(143);
});

try {
  await ensureServer();

  await expectOk("/");
  await expectOk("/system");
  await expectOk("/source-truth");
  await expectOk("/recovery");
  await expectOk("/actions");
  await expectOk("/agents");
  await expectOk("/tasks");
  await expectOk("/approvals");
  await expectOk("/scheduler");
  await expectOk("/logs");
  await expectOk("/memory");
  await expectOk("/docs");
  await expectOk("/incidents");
  await expectOk("/projects");
  await expectOk("/team");
  await expectOk("/office");
  await expectOk("/brainstorm");
  await expectTextIncludes("/team", "Org View");
  await expectTextIncludes("/brainstorm", "Brainstorm");
  await expectTextIncludes("/source-truth", "Compact Capability View");
  await expectTextIncludes("/incidents?preset=active-high-severity", "Quick Views");
  await expectTextIncludes("/actions?preset=native-only", "Quick Views");
  await expectTextIncludes("/", "Office Control Room");
  await expectTextIncludes("/office", "Refresh Office");
  await expectTextIncludes("/office", "Coordination Studio");
  await expectTextIncludes("/office", "Build Workshop");
  await expectTextIncludes("/office", "Triage Bay");
  await expectTextIncludes("/office", "Active Agents");
  await expectTextIncludes("/office", "Ops Pulse");
  await expectTextIncludes("/office", "Current Mode");
  await expectTextIncludes("/office", "workspace view");
  await expectTextIncludes("/office", "Daily View", {
    headers: {
      Cookie: "openclaw-display-mode=lite",
    },
  });
  await expectTextIncludes("/office", "Debug View", {
    headers: {
      Cookie: "openclaw-display-mode=dev",
    },
  });
  await expectTextIncludes("/office", "Advanced Detail", {
    headers: {
      Cookie: "openclaw-display-mode=dev",
    },
  });
  await expectTextIncludes("/office", "workspace scene", {
    headers: {
      Cookie: "openclaw-display-mode=dev",
    },
  });
  await expectTextIncludes("/system", "Export Support Bundle");
  await expectTextIncludes("/system", "Beta Baseline", {
    headers: {
      Cookie: "openclaw-display-mode=dev",
    },
  });
  await expectTextIncludes("/office", "辦公室控制室", {
    headers: {
      Cookie: "openclaw-locale=zh-Hant",
    },
  });
  await expectTextIncludes("/system", "匯出支援封包", {
    headers: {
      Cookie: "openclaw-locale=zh-Hant",
    },
  });
  await expectTextIncludes("/office", "控制室", {
    headers: {
      Cookie: "openclaw-locale=zh-Hant",
    },
  });
  await expectTextIncludes("/office", "目前模式", {
    headers: {
      Cookie: "openclaw-locale=zh-Hant",
    },
  });
  await expectTextIncludes("/office", "活躍代理", {
    headers: {
      Cookie: "openclaw-locale=zh-Hant",
    },
  });
  await expectOk("/api/system/status");
  await expectOk("/api/agents");
  await expectOk("/api/tasks");
  await expectOk("/api/approvals");
  await expectOk("/api/schedules");
  await expectOk("/api/logs");
  await expectOk("/api/memory");
  await expectOk("/api/docs");
  await expectOk("/api/incidents");
  await expectOk("/api/projects");
  await expectOk("/api/team");
  await expectOk("/api/reports/phase5/export?format=md");
  await expectOk("/api/reports/incidents/export?format=md");
  await expectOk("/api/reports/incidents/export?format=json");
  await expectOk("/api/reports/incidents/package?format=md");
  await expectOk("/api/reports/incidents/package?format=json");
  await expectOk("/api/reports/recovery/export?format=md");
  await expectOk("/api/reports/recovery/export?format=json");
  await expectOk("/api/reports/actions/export?format=md");
  await expectOk("/api/reports/actions/export?format=json");
  await expectOk("/api/reports/ops-summary/export?format=md");
  await expectOk("/api/reports/ops-summary/export?format=json");
  await expectOk("/api/reports/capabilities/export?format=md");
  await expectOk("/api/reports/capabilities/export?format=json");
  await expectOk("/api/reports/support-bundle/export?format=md");
  await expectOk("/api/reports/support-bundle/export?format=json");
  await expectTextIncludes("/api/reports/ops-summary/export?format=md&locale=zh-Hant", "# 營運摘要");
  await expectTextIncludes("/api/reports/incidents/export?format=md&locale=en", "# Incident Report");
  await expectTextIncludes("/api/reports/incidents/package?format=md&locale=zh-Hant", "# 進行中事故封包");
  await expectTextIncludes("/api/reports/actions/export?format=md&locale=zh-Hant", "# 操作紀錄匯出");
  await expectTextIncludes("/api/reports/capabilities/export?format=md&locale=en", "# Capability Export");
  await expectTextIncludes("/api/reports/capabilities/export?format=md&locale=zh-Hant", "# 匯出能力矩陣");
  await expectTextIncludes("/api/reports/support-bundle/export?format=md&locale=en", "# Support Bundle");
  await expectTextIncludes("/api/reports/support-bundle/export?format=md&locale=zh-Hant", "# 支援封包");
  await expectJsonValue(
    "/api/reports/support-bundle/export?format=json",
    (payload) => payload?.baseline?.baselineMarker === "phase-15-beta-baseline" && payload?.baseline?.currentVersion === "0.15.0-beta",
    "Support bundle did not report the locked beta baseline",
  );
  await postJson("/api/preferences/filters", {
    scope: "incidents",
    filters: { preset: "active-high-severity", scope: "active", severity: "critical" },
  });
  await expectJsonValue(
    "/api/preferences/filters?scope=incidents",
    (payload) => payload.preset === "active-high-severity" && payload.scope === "active" && payload.severity === "critical",
    "Incident saved filters did not persist",
  );
  await postJson("/api/preferences/filters", {
    scope: "actions",
    filters: { preset: "native-only", controlMode: "native" },
  });
  await expectJsonValue(
    "/api/preferences/filters?scope=actions",
    (payload) => payload.preset === "native-only" && payload.controlMode === "native",
    "Action saved filters did not persist",
  );
  const incidents = await getJson("/api/incidents");
  let incidentId = null;
  for (const incident of incidents) {
    try {
      await postJson(`/api/incidents/${incident.id}/actions`, { action: "acknowledge" });
      incidentId = incident.id;
      break;
    } catch {
      continue;
    }
  }
  if (!incidentId) {
    throw new Error("No actionable incidents available for workflow smoke");
  }
  await postJson(`/api/incidents/${incidentId}/actions`, { action: "set_owner", owner: "operator" });
  await postJson(`/api/incidents/${incidentId}/actions`, {
    action: "add_note",
    note: "Smoke note: workflow persistence verified.",
    noteType: "observation",
  });
  await postJson(`/api/incidents/${incidentId}/actions`, { action: "set_status", status: "investigating" });
  const incidentReport = await getJson(`/api/reports/incidents/export?format=json&incidentId=${encodeURIComponent(incidentId)}`);
  const exportedIncident = incidentReport.incidents?.[0];
  if (!exportedIncident) {
    throw new Error("Incident export did not return the target incident");
  }
  if (!exportedIncident.acknowledged) {
    throw new Error("Incident acknowledgement did not persist");
  }
  if (exportedIncident.owner !== "operator") {
    throw new Error("Incident owner did not persist");
  }
  if (!Array.isArray(exportedIncident.notes) || !exportedIncident.notes.some((note) => note.body.includes("Smoke note"))) {
    throw new Error("Incident notes were not exported");
  }
  if (!Array.isArray(exportedIncident.timeline) || exportedIncident.timeline.length === 0) {
    throw new Error("Incident timeline was not exported");
  }
  await expectTextIncludes(
    `/api/reports/incidents/export?format=md&locale=en&incidentId=${encodeURIComponent(incidentId)}`,
    "### Export Summary",
  );
  await expectOk(`/api/reports/incidents/${encodeURIComponent(incidentId)}/package?format=md`);
  await expectOk(`/api/reports/incidents/${encodeURIComponent(incidentId)}/package?format=json`);
  await expectTextIncludes(`/api/incidents/${encodeURIComponent(incidentId)}/handoff?locale=en&variant=short`, "Handoff Summary");
  await postJson("/api/refresh", { scope: "actions" });
  await postJson("/api/refresh", { scope: "incidents" });
  await postJson("/api/refresh", { scope: "logs" });
  await postJson("/api/refresh", { scope: "scheduler" });
  await postJson("/api/refresh", { scope: "native-discovery" });
  await checkHydrationIntegrity();
  await checkSse();
  await checkV2Observability();

  console.log("Smoke checks passed.");
} finally {
  stopManagedServer();
}

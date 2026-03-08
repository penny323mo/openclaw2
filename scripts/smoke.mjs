const baseUrl = process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3000";

async function expectOk(pathname) {
  const response = await fetch(`${baseUrl}${pathname}`);
  if (!response.ok) {
    throw new Error(`${pathname} returned ${response.status}`);
  }
  return response;
}

async function expectTextIncludes(pathname, expected) {
  const response = await expectOk(pathname);
  const text = await response.text();
  if (!text.includes(expected)) {
    throw new Error(`${pathname} did not include expected text: ${expected}`);
  }
}

async function postJson(pathname, body) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${pathname} returned ${response.status}`);
  }
  return response.json();
}

async function getJson(pathname) {
  const response = await expectOk(pathname);
  return response.json();
}

async function checkSse() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(`${baseUrl}/api/events`, {
      headers: { Accept: "text/event-stream" },
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      throw new Error("SSE endpoint unavailable");
    }
    const reader = response.body.getReader();
    const chunk = await reader.read();
    if (chunk.done || !new TextDecoder().decode(chunk.value).includes("data:")) {
      throw new Error("SSE stream did not emit data");
    }
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}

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
await expectOk("/office");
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
await expectOk("/api/reports/recovery/export?format=md");
await expectOk("/api/reports/recovery/export?format=json");
await expectOk("/api/reports/actions/export?format=md");
await expectOk("/api/reports/actions/export?format=json");
await expectOk("/api/reports/ops-summary/export?format=md");
await expectOk("/api/reports/ops-summary/export?format=json");
await expectTextIncludes("/api/reports/ops-summary/export?format=md&locale=zh-Hant", "# 營運摘要");
await expectTextIncludes("/api/reports/incidents/export?format=md&locale=en", "# Incident Report");
await expectTextIncludes("/api/reports/actions/export?format=md&locale=zh-Hant", "# 操作紀錄匯出");
const incidents = await getJson("/api/incidents");
const incidentId = incidents[0]?.id;
if (!incidentId) {
  throw new Error("No incidents available for workflow smoke");
}
await postJson(`/api/incidents/${incidentId}/actions`, { action: "acknowledge" });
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
await postJson("/api/refresh", { scope: "actions" });
await postJson("/api/refresh", { scope: "incidents" });
await postJson("/api/refresh", { scope: "logs" });
await postJson("/api/refresh", { scope: "scheduler" });
await checkSse();

console.log("Smoke checks passed.");

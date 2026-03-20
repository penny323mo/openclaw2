import { getLiveEvents } from "@/lib/openclaw/connector";

const encoder = new TextEncoder();

const templates = [
  { source: "gateway", severity: "info", event_type: "heartbeat", message: "Gateway heartbeat confirmed.", agent: "Main Agent" },
  { source: "scheduler", severity: "warning", event_type: "next_run_shift", message: "Scheduler window moved by 30 seconds.", agent: "Watchtower" },
  { source: "memory", severity: "info", event_type: "index_refresh", message: "Memory index refresh completed.", agent: "Archivist" },
] as const;

export async function GET() {
  let interval: ReturnType<typeof setInterval> | undefined;
  let closed = false;

  let templateIndex = 0;
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (payload: unknown) => {
        if (closed) {
          return;
        }
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          closed = true;
          if (interval) {
            clearInterval(interval);
          }
        }
      };

      emit({
        id: `stream-open-${Date.now()}`,
        timestamp: new Date().toISOString(),
        source: "dashboard",
        severity: "info",
        event_type: "stream_open",
        message: "Live event stream connected.",
        agent: null,
        task_id: null,
        incident_id: null,
      });

      const initial = await getLiveEvents();
      initial.slice(0, 3).forEach((event) => {
        emit(event);
      });

      interval = setInterval(() => {
        const template = templates[templateIndex % templates.length];
        templateIndex += 1;
        emit({
          id: `stream-${Date.now()}`,
          timestamp: new Date().toISOString(),
          task_id: null,
          incident_id: null,
          ...template,
        });
      }, 5000);
    },
    cancel() {
      closed = true;
      if (interval) {
        clearInterval(interval);
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

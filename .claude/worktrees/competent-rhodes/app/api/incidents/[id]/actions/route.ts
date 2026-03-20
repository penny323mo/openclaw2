import { NextRequest, NextResponse } from "next/server";
import {
  acknowledgeIncident,
  addIncidentNote,
  getIncidentById,
  killTask,
  rerunTask,
  resolveIncident,
  restartGateway,
  runDoctor,
  updateIncidentOwner,
  updateIncidentStatus,
} from "@/lib/openclaw/connector";
import { jsonError } from "@/lib/api/http";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = (await request.json()) as {
      action: string;
      owner?: string;
      note?: string;
      noteType?: "observation" | "action" | "handoff" | "recovery";
      status?: "open" | "acknowledged" | "investigating" | "mitigated" | "resolved";
    };
    const { id } = await params;
    const incident = await getIncidentById(id);
    if (!incident) {
      return jsonError("Incident not found", 404);
    }
    if (body.action === "acknowledge") {
      return NextResponse.json(await acknowledgeIncident(id));
    }
    if (body.action === "set_owner") {
      return NextResponse.json(await updateIncidentOwner(id, body.owner ?? ""));
    }
    if (body.action === "add_note") {
      return NextResponse.json(await addIncidentNote(id, { note: body.note ?? "", noteType: body.noteType }));
    }
    if (body.action === "set_status") {
      return NextResponse.json(await updateIncidentStatus(id, body.status ?? "open"));
    }
    if (body.action === "resolve") {
      return NextResponse.json(await resolveIncident(id));
    }
    if (body.action === "restart_gateway") {
      return NextResponse.json(await restartGateway());
    }
    if (body.action === "run_doctor") {
      return NextResponse.json(await runDoctor());
    }
    if (body.action === "rerun_task" && incident.related_task) {
      return NextResponse.json(await rerunTask(incident.related_task));
    }
    if (body.action === "kill_task" && incident.related_task) {
      return NextResponse.json(await killTask(incident.related_task));
    }
    return jsonError("Unsupported incident action", 400);
  } catch (error) {
    return jsonError(error, 400);
  }
}

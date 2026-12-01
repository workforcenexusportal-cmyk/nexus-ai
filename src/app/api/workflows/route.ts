import { requireContext } from "@/lib/auth";
import { createWorkflow, listWorkflows, WRITE_ROLES } from "@/lib/backend";
import { errorResponse, readJson } from "@/lib/http";
import { throttle } from "@/lib/redis";
import { planSteps } from "@/lib/workflow-engine";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const context = await requireContext();
    return Response.json({ data: await listWorkflows(context) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const context = await requireContext(WRITE_ROLES);
    await throttle(`workflows:${context.tenantId}:${context.userId}`, 60);
    const body = await readJson(request);
    // Reject definitions that could never run, rather than failing later at run time.
    if (body && typeof body === "object" && "definition" in body) planSteps((body as { definition?: unknown }).definition);
    const workflow = await createWorkflow(context, body);
    return Response.json({ data: workflow }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

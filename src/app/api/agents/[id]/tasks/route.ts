import { listAgentTasks, runAgentTask } from "@/lib/agents";
import { requireContext } from "@/lib/auth";
import { WRITE_ROLES } from "@/lib/backend";
import { errorResponse, readJson } from "@/lib/http";
import { throttle } from "@/lib/redis";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const context = await requireContext();
    const { id } = await params;
    return Response.json({ data: await listAgentTasks(context, id) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, { params }: RouteParams) {
  try {
    const context = await requireContext(WRITE_ROLES);
    await throttle(`agent-task:${context.tenantId}:${context.userId}`, 20);
    const { id } = await params;
    const task = await runAgentTask(context, id, await readJson(request));
    return Response.json({ data: task }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

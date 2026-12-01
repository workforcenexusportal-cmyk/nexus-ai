import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { ADMIN_ROLES } from "@/lib/backend";
import { errorResponse, parseInput, readJson } from "@/lib/http";
import { throttle } from "@/lib/redis";
import { decideRun } from "@/lib/workflows";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type RouteParams = { params: Promise<{ id: string; runId: string }> };

const bodySchema = z.object({ decision: z.enum(["approve", "reject"]) });

export async function POST(request: Request, { params }: RouteParams) {
  try {
    const context = await requireContext(ADMIN_ROLES);
    await throttle(`workflow-run:${context.tenantId}:${context.userId}`, 20);
    const { id, runId } = await params;
    const body = parseInput(bodySchema, await readJson(request));
    return Response.json({ data: await decideRun(context, id, runId, body.decision) });
  } catch (error) {
    return errorResponse(error);
  }
}

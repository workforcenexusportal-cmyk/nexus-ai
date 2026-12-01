import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { WRITE_ROLES } from "@/lib/backend";
import { errorResponse, parseInput, readJson } from "@/lib/http";
import { throttle } from "@/lib/redis";
import { listRuns, startRun } from "@/lib/workflows";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type RouteParams = { params: Promise<{ id: string }> };

const bodySchema = z.object({ input: z.string().max(20_000).optional() });

export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const context = await requireContext();
    const { id } = await params;
    return Response.json({ data: await listRuns(context, id) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, { params }: RouteParams) {
  try {
    const context = await requireContext(WRITE_ROLES);
    await throttle(`workflow-run:${context.tenantId}:${context.userId}`, 20);
    const { id } = await params;
    const body = parseInput(bodySchema, await readJson(request));
    const run = await startRun(context, id, body.input?.trim() ?? "");
    return Response.json({ data: run }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

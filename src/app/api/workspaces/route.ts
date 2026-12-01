import { requireContext } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import * as store from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const context = await requireContext();
    const where = { tenantId: context.tenantId };
    const [leads, workflows, agents, workflowRuns, agentTasks, documents] = await Promise.all([
      store.count("lead", where),
      store.count("workflow", where),
      store.count("agent", where),
      store.count("workflowRun", where),
      store.count("agentTask", where),
      store.count("document", where),
    ]);
    return Response.json({
      data: {
        tenantId: context.tenantId,
        role: context.roles[0] ?? "viewer",
        persistent: await store.usingDatabase(),
        metrics: { leads, workflows, agents, workflowRuns, agentTasks, documents },
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

import { createAgent } from "@/lib/agents";
import { requireContext } from "@/lib/auth";
import { ADMIN_ROLES, listAgents } from "@/lib/backend";
import { errorResponse, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const context = await requireContext();
    return Response.json({ data: await listAgents(context) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const context = await requireContext(ADMIN_ROLES);
    const agent = await createAgent(context, await readJson(request));
    return Response.json({ data: agent }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

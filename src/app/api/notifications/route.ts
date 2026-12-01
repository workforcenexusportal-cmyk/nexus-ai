import { requireContext } from "@/lib/auth";
import { errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const context = await requireContext();
    return Response.json({
      data: [{ id: "notice-1", tenantId: context.tenantId, type: "system", title: "Control plane ready", message: "Create your first workflow to begin.", read: false, createdAt: new Date().toISOString() }],
    });
  } catch (error) {
    return errorResponse(error);
  }
}

import { requireContext } from "@/lib/auth";
import { ADMIN_ROLES, listAuditEvents } from "@/lib/backend";
import { errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const context = await requireContext(ADMIN_ROLES);
    return Response.json({ data: await listAuditEvents(context) });
  } catch (error) {
    return errorResponse(error);
  }
}

import { requireContext } from "@/lib/auth";
import { ADMIN_ROLES } from "@/lib/backend";
import { errorResponse } from "@/lib/http";
import { usageSummary } from "@/lib/usage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const context = await requireContext(ADMIN_ROLES);
    return Response.json({ data: await usageSummary(context) });
  } catch (error) {
    return errorResponse(error);
  }
}

import { requireContext } from "@/lib/auth";
import { WRITE_ROLES } from "@/lib/backend";
import { errorResponse } from "@/lib/http";
import { deleteDocument } from "@/lib/knowledge";

export const dynamic = "force-dynamic";

type RouteParams = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, { params }: RouteParams) {
  try {
    const context = await requireContext(WRITE_ROLES);
    const { id } = await params;
    await deleteDocument(context, id);
    return Response.json({ data: { id, deleted: true } });
  } catch (error) {
    return errorResponse(error);
  }
}

import { requireContext } from "@/lib/auth";
import { WRITE_ROLES } from "@/lib/backend";
import { errorResponse, readJson } from "@/lib/http";
import { createDocument, listDocuments } from "@/lib/knowledge";
import { throttle } from "@/lib/redis";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  try {
    const context = await requireContext();
    return Response.json({ data: await listDocuments(context) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const context = await requireContext(WRITE_ROLES);
    await throttle(`documents:${context.tenantId}:${context.userId}`, 20);
    const document = await createDocument(context, await readJson(request));
    return Response.json({ data: document }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

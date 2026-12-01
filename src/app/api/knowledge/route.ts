import { requireContext } from "@/lib/auth";
import { errorResponse, readJson } from "@/lib/http";
import { answerQuestion } from "@/lib/knowledge";
import { throttle } from "@/lib/redis";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Answers a question from the workspace's indexed documents. */
export async function POST(request: Request) {
  try {
    const context = await requireContext();
    await throttle(`knowledge:${context.tenantId}:${context.userId}`, 20);
    return Response.json({ data: await answerQuestion(context, await readJson(request)) });
  } catch (error) {
    return errorResponse(error);
  }
}

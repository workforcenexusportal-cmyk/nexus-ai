import { z } from "zod";
import { aiConfigured, defaultModel, generateAIReply } from "@/lib/ai";
import { requireContext } from "@/lib/auth";
import { errorResponse, parseInput, readJson } from "@/lib/http";
import { throttle } from "@/lib/redis";
import { recordUsage } from "@/lib/usage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({
  message: z.string().trim().min(2).max(20_000),
  model: z.string().trim().min(1).max(64).optional(),
});

export async function POST(request: Request) {
  try {
    const context = await requireContext();
    await throttle(`ai-chat:${context.tenantId}:${context.userId}`, 20);
    const body = parseInput(bodySchema, await readJson(request));
    const reply = await generateAIReply(body.message, body.model ?? defaultModel());
    if (!aiConfigured()) return Response.json({ data: { message: reply.text, providerConfigured: false, usageId: null } });
    const usage = await recordUsage(context, { provider: reply.provider, model: reply.model, operation: "chat", inputTokens: reply.inputTokens, outputTokens: reply.outputTokens });
    return Response.json({ data: { message: reply.text, providerConfigured: true, usageId: usage.id } });
  } catch (error) {
    return errorResponse(error);
  }
}

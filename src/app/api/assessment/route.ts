import { z } from "zod";
import { publicContext } from "@/lib/auth";
import { createAuditEvent } from "@/lib/backend";
import { errorResponse, parseInput, readJson } from "@/lib/http";
import { clientKey, throttle } from "@/lib/redis";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  answers: z.array(z.number().min(1).max(3)).min(3).max(20),
  email: z.string().trim().max(254).optional(),
});

/** Public endpoint used by the website's readiness assessment. */
export async function POST(request: Request) {
  try {
    await throttle(`assessment:${clientKey(request)}`, 20);
    const body = parseInput(bodySchema, await readJson(request));
    const total = body.answers.reduce((sum, answer) => sum + answer, 0);
    const score = Math.min(100, Math.round((total / (body.answers.length * 3)) * 100));
    await createAuditEvent(await publicContext(), "assessment.completed", "assessment", { score, email: body.email ?? null });
    return Response.json({ data: { score, signal: score >= 70 ? "strong" : score >= 45 ? "developing" : "emerging" } });
  } catch (error) {
    return errorResponse(error);
  }
}

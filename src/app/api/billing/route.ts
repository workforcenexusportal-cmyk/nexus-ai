import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { ADMIN_ROLES } from "@/lib/backend";
import { billingOverview, createCheckout } from "@/lib/billing";
import { appOrigin } from "@/lib/config";
import { errorResponse, parseInput, readJson } from "@/lib/http";
import { throttle } from "@/lib/redis";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ plan: z.string().trim().min(1).max(40) });

export async function GET() {
  try {
    const context = await requireContext();
    return Response.json({ data: await billingOverview(context) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Starts a Stripe Checkout session and returns the URL to send the browser to. */
export async function POST(request: Request) {
  try {
    const context = await requireContext(ADMIN_ROLES);
    await throttle(`billing:${context.tenantId}`, 10);
    const body = parseInput(bodySchema, await readJson(request));
    const url = await createCheckout(context, body.plan, appOrigin(request));
    return Response.json({ data: { url } }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

import { applyStripeEvent, verifyStripeEvent } from "@/lib/billing";
import { ApiError, errorResponse } from "@/lib/http";
import { processOnce } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

/** Authenticated by Stripe's signature over the raw body, not by a session. */
export async function POST(request: Request) {
  try {
    const signature = request.headers.get("stripe-signature");
    if (!signature) throw new ApiError("SIGNATURE_REQUIRED", 400);
    const event = verifyStripeEvent(await request.text(), signature);
    const outcome = await processOnce("stripe", event.id, event.type, () => applyStripeEvent(event));
    return Response.json({ received: true, ...outcome });
  } catch (error) {
    return errorResponse(error);
  }
}

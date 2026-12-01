import { publicContext } from "@/lib/auth";
import { appOrigin } from "@/lib/config";
import { ApiError, errorResponse } from "@/lib/http";
import { applyHubspotEvent, parseHubspotEvents, verifyHubspotSignature } from "@/lib/hubspot";
import { processOnce } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

/** Authenticated by HubSpot's v3 signature over the raw body, not by a session. */
export async function POST(request: Request) {
  try {
    const secret = process.env.HUBSPOT_WEBHOOK_SECRET;
    if (!secret) throw new ApiError("HUBSPOT_NOT_CONFIGURED", 503);

    const body = await request.text();
    const requested = new URL(request.url);
    const valid = verifyHubspotSignature({
      method: request.method,
      url: `${appOrigin(request)}${requested.pathname}${requested.search}`,
      body,
      signature: request.headers.get("x-hubspot-signature-v3"),
      timestamp: request.headers.get("x-hubspot-request-timestamp"),
      secret,
    });
    if (!valid) throw new ApiError("INVALID_SIGNATURE", 401);

    let payload: unknown;
    try {
      payload = JSON.parse(body);
    } catch {
      throw new ApiError("INVALID_JSON", 400);
    }

    // HubSpot is the platform's own CRM, so its events apply to the workspace that owns website leads.
    const { tenantId } = await publicContext();
    let applied = 0;
    let duplicates = 0;
    for (const event of parseHubspotEvents(payload)) {
      const outcome = await processOnce("hubspot", event.key, event.type, () => applyHubspotEvent(event, tenantId));
      if (outcome.duplicate) duplicates += 1;
      else if (outcome.result === "applied") applied += 1;
    }
    return Response.json({ received: true, applied, duplicates });
  } catch (error) {
    return errorResponse(error);
  }
}

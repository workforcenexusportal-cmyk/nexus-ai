import { publicContext, requireContext, sessionContext } from "@/lib/auth";
import { createLead, listLeads, WRITE_ROLES } from "@/lib/backend";
import { errorResponse, readJson } from "@/lib/http";
import { pushLeadToHubspot } from "@/lib/hubspot";
import { clientKey, throttle } from "@/lib/redis";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const context = await requireContext(WRITE_ROLES);
    return Response.json({ data: await listLeads(context) });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * Public endpoint used by the website's lead form. Signed-in members create the lead in their own
 * workspace; anonymous submissions go to the public workspace.
 */
export async function POST(request: Request) {
  try {
    await throttle(`leads:${clientKey(request)}`, 20);
    const context = (await sessionContext()) ?? (await publicContext());
    const lead = await createLead(context, await readJson(request));
    // Only website leads go to the platform's CRM; a customer workspace's own leads stay in that workspace.
    const isWebsiteLead = lead.tenantId === (await publicContext()).tenantId;
    const hubspotId = isWebsiteLead ? await pushLeadToHubspot(lead) : null;
    return Response.json({ data: hubspotId ? { ...lead, hubspotId } : lead }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

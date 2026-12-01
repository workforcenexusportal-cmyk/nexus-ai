import { requireContext } from "@/lib/auth";
import { WRITE_ROLES } from "@/lib/backend";
import { errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

const providers = [
  { id: "openai", label: "OpenAI", env: "OPENAI_API_KEY" },
  { id: "azure-openai", label: "Azure OpenAI", env: "AZURE_OPENAI_API_KEY" },
  { id: "stripe", label: "Stripe", env: "STRIPE_SECRET_KEY" },
  { id: "hubspot", label: "HubSpot", env: "HUBSPOT_ACCESS_TOKEN" },
  { id: "qdrant", label: "Qdrant", env: "QDRANT_URL" },
  { id: "redis", label: "Redis", env: "REDIS_URL" },
];

export async function GET() {
  try {
    await requireContext(WRITE_ROLES);
    return Response.json({ data: providers.map(provider => ({ id: provider.id, label: provider.label, configured: Boolean(process.env[provider.env]) })) });
  } catch (error) {
    return errorResponse(error);
  }
}

import { createHmac, timingSafeEqual } from "node:crypto";
import type { Lead, LeadStatus } from "@/lib/backend";
import * as store from "@/lib/store";

const HUBSPOT_API = "https://api.hubapi.com";
const MAX_TIMESTAMP_SKEW_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5000;

export type SignatureInput = { method: string; url: string; body: string; signature: string | null; timestamp: string | null; secret: string; now?: number };
export type HubspotEvent = { key: string; type: string; objectId: string | null; propertyName: string | null; propertyValue: string | null };

/**
 * HubSpot v3 request signature: base64(HMAC-SHA256(app secret, method + url + body + timestamp)),
 * rejected when the timestamp is more than five minutes from now. `url` must be the full URL HubSpot called.
 */
export function verifyHubspotSignature(input: SignatureInput): boolean {
  if (!input.signature || !input.timestamp || !input.secret) return false;
  const sentAt = Number(input.timestamp);
  if (!Number.isFinite(sentAt) || Math.abs((input.now ?? Date.now()) - sentAt) > MAX_TIMESTAMP_SKEW_MS) return false;
  const expected = createHmac("sha256", input.secret).update(`${input.method}${input.url}${input.body}${input.timestamp}`, "utf8").digest();
  const received = Buffer.from(input.signature, "base64");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export function hubspotConfigured(): boolean {
  return Boolean(process.env.HUBSPOT_ACCESS_TOKEN);
}

export function contactProperties(lead: Pick<Lead, "name" | "email" | "company">): Record<string, string> {
  const [firstname, ...rest] = lead.name.trim().split(/\s+/);
  const properties: Record<string, string> = { email: lead.email, firstname, lifecyclestage: "lead" };
  if (rest.length > 0) properties.lastname = rest.join(" ");
  if (lead.company) properties.company = lead.company;
  return properties;
}

function hubspotFetch(path: string, method: "GET" | "POST", body?: unknown): Promise<Response> {
  return fetch(`${HUBSPOT_API}${path}`, {
    method,
    headers: { authorization: `Bearer ${process.env.HUBSPOT_ACCESS_TOKEN}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

async function contactId(response: Response): Promise<string | null> {
  const payload = (await response.json().catch(() => null)) as { id?: unknown } | null;
  return typeof payload?.id === "string" && payload.id ? payload.id : null;
}

/**
 * Creates the lead as a HubSpot contact, or links the existing contact with the same email, and stores
 * the contact id on the lead. Returns null when HubSpot is not configured or the sync fails; it never
 * throws, so a HubSpot outage cannot lose a lead.
 */
export async function pushLeadToHubspot(lead: Lead): Promise<string | null> {
  if (!hubspotConfigured()) return null;
  try {
    let id: string | null = null;
    const created = await hubspotFetch("/crm/v3/objects/contacts", "POST", { properties: contactProperties(lead) });
    if (created.ok) {
      id = await contactId(created);
    } else if (created.status === 409) {
      const existing = await hubspotFetch(`/crm/v3/objects/contacts/${encodeURIComponent(lead.email)}?idProperty=email`, "GET");
      if (existing.ok) id = await contactId(existing);
    } else {
      console.error(`HubSpot contact creation failed with status ${created.status}.`);
    }
    if (id) await store.update("lead", { id: lead.id, tenantId: lead.tenantId }, { hubspotId: id });
    return id;
  } catch (error) {
    console.error("HubSpot lead sync failed", error);
    return null;
  }
}

function part(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

/** Normalises a webhook payload. HubSpot's `eventId` alone is not unique, so the key combines several fields. */
export function parseHubspotEvents(payload: unknown): HubspotEvent[] {
  const items: unknown[] = Array.isArray(payload) ? payload : [payload];
  const events: HubspotEvent[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const value = item as Record<string, unknown>;
    const type = part(value.subscriptionType);
    if (!type) continue;
    events.push({
      key: [part(value.subscriptionId), part(value.eventId), part(value.objectId), part(value.occurredAt)].join(":"),
      type,
      objectId: part(value.objectId) || null,
      propertyName: part(value.propertyName) || null,
      propertyValue: part(value.propertyValue) || null,
    });
  }
  return events;
}

const LIFECYCLE_TO_STATUS: Record<string, LeadStatus> = {
  subscriber: "NEW",
  lead: "NEW",
  marketingqualifiedlead: "QUALIFIED",
  salesqualifiedlead: "QUALIFIED",
  opportunity: "OPPORTUNITY",
  customer: "WON",
  evangelist: "WON",
};

export function leadStatusForLifecycle(stage: string | null): LeadStatus | null {
  return LIFECYCLE_TO_STATUS[(stage ?? "").toLowerCase()] ?? null;
}

/** Mirrors a contact's lifecycle stage change onto the matching lead in the given workspace. */
export async function applyHubspotEvent(event: HubspotEvent, tenantId: string): Promise<"applied" | "ignored"> {
  if (event.type !== "contact.propertyChange" || event.propertyName !== "lifecyclestage" || !event.objectId) return "ignored";
  const status = leadStatusForLifecycle(event.propertyValue);
  if (!status) return "ignored";
  const updated = await store.update("lead", { tenantId, hubspotId: event.objectId }, { status });
  return updated ? "applied" : "ignored";
}

import Stripe from "stripe";
import { createAuditEvent, type TenantContext } from "@/lib/backend";
import { ApiError } from "@/lib/http";
import * as store from "@/lib/store";

export type Plan = { id: string; name: string; price: string; interval: string; features: string[]; priceEnv?: string };
export type Subscription = {
  id: string;
  tenantId: string;
  plan: string;
  status: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  updatedAt: Date | string;
};
export type StripeEvent = { id: string; type: string; object: Record<string, unknown> };

/** Plans with a `priceEnv` are sold through Stripe Checkout; the others are arranged with sales. */
export const PLANS: Plan[] = [
  { id: "pilot", name: "Transformation Sprint", price: "€2,500–€10,000", interval: "fixed", features: ["Defined workflow scope", "ROI model", "Production path"] },
  { id: "growth", name: "Growth", price: "€2,999", interval: "month", features: ["10 AI agents", "10,000 tasks", "Priority support"], priceEnv: "STRIPE_PRICE_GROWTH" },
  { id: "scale", name: "Scale", price: "€7,999", interval: "month", features: ["Unlimited workflows", "Advanced analytics", "Dedicated success"], priceEnv: "STRIPE_PRICE_SCALE" },
  { id: "enterprise", name: "Enterprise", price: "Custom", interval: "contract", features: ["SSO and SCIM", "Data residency", "SLA and dedicated support"] },
];

const LIVE_STATUSES = ["active", "trialing", "past_due", "unpaid", "incomplete"];

let cachedStripe: Stripe | undefined;

function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new ApiError("BILLING_NOT_CONFIGURED", 503);
  cachedStripe ??= new Stripe(key);
  return cachedStripe;
}

function checkoutPrice(plan: Plan): string | null {
  return plan.priceEnv ? process.env[plan.priceEnv] || null : null;
}

export async function getSubscription(tenantId: string): Promise<Subscription | null> {
  return store.findFirst<Subscription>("subscription", { tenantId });
}

export async function billingOverview(context: TenantContext) {
  const subscription = await getSubscription(context.tenantId);
  const stripeReady = Boolean(process.env.STRIPE_SECRET_KEY);
  return {
    tenantId: context.tenantId,
    subscription: subscription ? { plan: subscription.plan, status: subscription.status, live: LIVE_STATUSES.includes(subscription.status) } : null,
    plans: PLANS.map(plan => ({ id: plan.id, name: plan.name, price: plan.price, interval: plan.interval, features: plan.features, checkout: stripeReady && checkoutPrice(plan) !== null })),
  };
}

/** Creates a Stripe Checkout session for a subscription plan and returns its URL. */
export async function createCheckout(context: TenantContext, planId: string, origin: string): Promise<string> {
  const plan = PLANS.find(candidate => candidate.id === planId);
  if (!plan) throw new ApiError("PLAN_NOT_FOUND", 400);
  if (!plan.priceEnv) throw new ApiError("PLAN_REQUIRES_SALES", 400);
  const price = checkoutPrice(plan);
  if (!price) throw new ApiError("BILLING_NOT_CONFIGURED", 503);

  // A second checkout would create a second paid subscription for the same workspace.
  const existing = await getSubscription(context.tenantId);
  if (existing && LIVE_STATUSES.includes(existing.status)) throw new ApiError("SUBSCRIPTION_EXISTS", 409);

  const metadata = { tenantId: context.tenantId, plan: plan.id };
  let url: string | null;
  try {
    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price, quantity: 1 }],
      success_url: `${origin}/client-portal?billing=success`,
      cancel_url: `${origin}/client-portal?billing=cancelled`,
      client_reference_id: context.tenantId,
      metadata,
      subscription_data: { metadata },
      ...(existing?.stripeCustomerId ? { customer: existing.stripeCustomerId } : {}),
    });
    url = session.url;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error("Stripe checkout failed", error);
    throw new ApiError("BILLING_UNAVAILABLE", 502);
  }
  if (!url) throw new ApiError("BILLING_UNAVAILABLE", 502);
  await createAuditEvent(context, "billing.checkout.created", `plan:${plan.id}`);
  return url;
}

/** Verifies the Stripe signature over the raw request body. Throws INVALID_SIGNATURE when it does not match. */
export function verifyStripeEvent(payload: string, signature: string): StripeEvent {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new ApiError("BILLING_NOT_CONFIGURED", 503);
  const client = stripe();
  try {
    const event = client.webhooks.constructEvent(payload, signature, secret);
    return { id: event.id, type: event.type, object: event.data.object as unknown as Record<string, unknown> };
  } catch {
    throw new ApiError("INVALID_SIGNATURE", 400);
  }
}

function text(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

/** Stripe references are either an id string or an expanded object with an `id`. */
function idOf(value: unknown): string | null {
  if (value && typeof value === "object") return text((value as { id?: unknown }).id);
  return text(value);
}

function metadataOf(object: Record<string, unknown>): Record<string, unknown> {
  return object.metadata && typeof object.metadata === "object" ? (object.metadata as Record<string, unknown>) : {};
}

async function saveSubscription(tenantId: string, changes: store.Row, defaults: store.Row = {}): Promise<void> {
  if (await store.update("subscription", { tenantId }, changes)) return;
  const created = await store.insertUnique("subscription", { plan: "unknown", status: "unknown", ...defaults, ...changes, tenantId }, { tenantId });
  // A concurrent delivery created it between the two calls.
  if (!created) await store.update("subscription", { tenantId }, changes);
}

/** Applies a verified Stripe event to the workspace's subscription record. */
export async function applyStripeEvent(event: StripeEvent): Promise<"applied" | "ignored"> {
  const metadata = metadataOf(event.object);
  const plan = text(metadata.plan);
  const customer = idOf(event.object.customer);

  if (event.type === "checkout.session.completed") {
    const tenantId = text(metadata.tenantId) ?? text(event.object.client_reference_id);
    if (!tenantId || event.object.mode !== "subscription") return "ignored";
    // Status is left to the subscription events, which may already have arrived; "active" is only the initial value.
    await saveSubscription(tenantId, { ...(plan ? { plan } : {}), stripeCustomerId: customer, stripeSubscriptionId: idOf(event.object.subscription) }, { status: "active" });
    return "applied";
  }

  if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const tenantId = text(metadata.tenantId);
    if (!tenantId) return "ignored";
    const status = event.type === "customer.subscription.deleted" ? "canceled" : (text(event.object.status) ?? "unknown");
    await saveSubscription(tenantId, { ...(plan ? { plan } : {}), status, stripeCustomerId: customer, stripeSubscriptionId: text(event.object.id) });
    return "applied";
  }

  return "ignored";
}

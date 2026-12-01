import type { TenantContext } from "@/lib/backend";
import * as store from "@/lib/store";

export type UsageEvent = {
  id: string;
  tenantId: string;
  provider: string;
  model: string;
  operation: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCost: number;
  createdAt: Date | string;
};

export type UsageInput = { provider: string; model: string; operation: string; inputTokens: number; outputTokens: number };
export type Price = { input: number; output: number };

/**
 * USD per one million tokens. These are list prices at the time of writing and will drift;
 * override or extend them with AI_PRICING_JSON, e.g. {"gpt-4o-mini":{"input":0.15,"output":0.6}}.
 */
const DEFAULT_PRICING: Record<string, Price> = {
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-4o": { input: 2.5, output: 10 },
  "text-embedding-3-small": { input: 0.02, output: 0 },
  "text-embedding-3-large": { input: 0.13, output: 0 },
};

const SUMMARY_WINDOW_DAYS = 30;
const SUMMARY_MAX_EVENTS = 5000;

export function parsePricing(json: string | undefined): Record<string, Price> {
  if (!json) return {};
  try {
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== "object") return {};
    const result: Record<string, Price> = {};
    for (const [model, value] of Object.entries(parsed as Record<string, unknown>)) {
      const price = value as { input?: unknown; output?: unknown } | null;
      if (price && typeof price.input === "number" && typeof price.output === "number") result[model] = { input: price.input, output: price.output };
    }
    return result;
  } catch {
    console.error("AI_PRICING_JSON is not valid JSON; using built-in prices.");
    return {};
  }
}

/** Exact model match first, then the longest known prefix (so dated variants inherit the base price). */
export function priceFor(model: string, pricing: Record<string, Price>): Price | null {
  if (pricing[model]) return pricing[model];
  const prefix = Object.keys(pricing)
    .filter(known => model.startsWith(known))
    .sort((a, b) => b.length - a.length)[0];
  return prefix ? pricing[prefix] : null;
}

/** Estimated USD cost. Returns 0 for models with no known price. */
export function estimateCost(model: string, inputTokens: number, outputTokens: number, pricing: Record<string, Price> = { ...DEFAULT_PRICING, ...parsePricing(process.env.AI_PRICING_JSON) }): number {
  const price = priceFor(model, pricing);
  if (!price) return 0;
  const cost = (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

export async function recordUsage(context: TenantContext, input: UsageInput): Promise<UsageEvent> {
  return store.insert<UsageEvent>("usageEvent", {
    tenantId: context.tenantId,
    provider: input.provider,
    model: input.model,
    operation: input.operation,
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    estimatedCost: estimateCost(input.model, input.inputTokens, input.outputTokens),
  });
}

export type UsageTotals = { requests: number; inputTokens: number; outputTokens: number; estimatedCost: number };

export function summarize(events: Pick<UsageEvent, "model" | "inputTokens" | "outputTokens" | "estimatedCost">[]): { totals: UsageTotals; byModel: Array<UsageTotals & { model: string }> } {
  const totals: UsageTotals = { requests: 0, inputTokens: 0, outputTokens: 0, estimatedCost: 0 };
  const models = new Map<string, UsageTotals>();
  for (const event of events) {
    const entry = models.get(event.model) ?? { requests: 0, inputTokens: 0, outputTokens: 0, estimatedCost: 0 };
    for (const target of [totals, entry]) {
      target.requests += 1;
      target.inputTokens += event.inputTokens;
      target.outputTokens += event.outputTokens;
      target.estimatedCost += event.estimatedCost;
    }
    models.set(event.model, entry);
  }
  const round = (value: number) => Math.round(value * 1_000_000) / 1_000_000;
  totals.estimatedCost = round(totals.estimatedCost);
  const byModel = [...models.entries()]
    .map(([model, entry]) => ({ model, ...entry, estimatedCost: round(entry.estimatedCost) }))
    .sort((a, b) => b.estimatedCost - a.estimatedCost || b.requests - a.requests);
  return { totals, byModel };
}

export async function usageSummary(context: TenantContext) {
  const from = new Date(Date.now() - SUMMARY_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const events = await store.findMany<UsageEvent>(
    "usageEvent",
    { tenantId: context.tenantId },
    { since: { field: "createdAt", from }, orderBy: { field: "createdAt", direction: "desc" }, take: SUMMARY_MAX_EVENTS },
  );
  return { windowDays: SUMMARY_WINDOW_DAYS, truncated: events.length === SUMMARY_MAX_EVENTS, ...summarize(events), recent: events.slice(0, 20) };
}

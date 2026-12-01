import { ApiError } from "@/lib/http";
import * as store from "@/lib/store";

/**
 * Runs `handler` at most once per provider event. The event is claimed before handling and released
 * if handling fails, so the provider's retry is processed instead of being dropped as a duplicate.
 */
export async function processOnce<T>(provider: string, eventId: string, type: string, handler: () => Promise<T>): Promise<{ duplicate: true } | { duplicate: false; result: T }> {
  if (!eventId) throw new ApiError("INVALID_EVENT", 400);
  const key = { provider, eventId };
  const claimed = await store.insertUnique("webhookEvent", { ...key, type }, key);
  if (!claimed) return { duplicate: true };
  try {
    return { duplicate: false, result: await handler() };
  } catch (error) {
    await store.remove("webhookEvent", key);
    throw error;
  }
}

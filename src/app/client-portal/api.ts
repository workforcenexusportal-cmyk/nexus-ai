export type Role = "owner" | "admin" | "operator" | "viewer";
export type SessionUser = { id: string; tenantId: string; role: Role; name?: string | null; email?: string | null };

const MESSAGES: Record<string, string> = {
  UNAUTHENTICATED: "Your session has expired. Please sign in again.",
  FORBIDDEN: "Your role does not allow this action.",
  RATE_LIMITED: "Too many requests. Please wait a moment and try again.",
  INVALID_INPUT: "Some of the input is missing or invalid.",
  NOT_FOUND: "That item no longer exists.",
  CONFLICT: "This item was changed by someone else. Refresh and try again.",
  AI_PROVIDER_NOT_CONFIGURED: "No AI provider is configured on the server (OPENAI_API_KEY is missing).",
  AI_REQUEST_FAILED: "The AI provider could not complete the request. Please try again.",
  WORKFLOW_HAS_NO_STEPS: "This workflow has no steps to run.",
  WORKFLOW_NOT_RUNNABLE: "This workflow is paused or archived.",
  BILLING_NOT_CONFIGURED: "Online checkout is not configured on the server.",
  BILLING_UNAVAILABLE: "The payment provider could not start checkout. Please try again.",
  SUBSCRIPTION_EXISTS: "This workspace already has a subscription. Contact us to change plans.",
  PLAN_REQUIRES_SALES: "This plan is arranged with our team rather than through checkout.",
  DOCUMENT_TOO_LARGE: "That document is too large to index.",
  DOCUMENT_EMPTY: "That document has no text to index.",
  VECTOR_STORE_ERROR: "The knowledge index is unavailable right now.",
  INTERNAL_ERROR: "Something went wrong on the server.",
};

export class RequestError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number) {
    super(MESSAGES[code] ?? code);
    this.name = "RequestError";
    this.code = code;
    this.status = status;
  }
}

/** Calls a JSON API route and returns its `data` payload. A defined `body` implies POST. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const hasBody = init.body !== undefined;
  const response = await fetch(path, {
    method: init.method ?? (hasBody ? "POST" : "GET"),
    headers: hasBody ? { "content-type": "application/json" } : undefined,
    body: hasBody ? JSON.stringify(init.body) : undefined,
  });
  const payload = (await response.json().catch(() => null)) as { data?: T; error?: string } | null;
  if (!response.ok) throw new RequestError(payload?.error ?? `HTTP_${response.status}`, response.status);
  return payload?.data as T;
}

export function describeError(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Something went wrong.";
}

export function canWrite(role: Role): boolean {
  return role === "owner" || role === "admin" || role === "operator";
}

export function isAdmin(role: Role): boolean {
  return role === "owner" || role === "admin";
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

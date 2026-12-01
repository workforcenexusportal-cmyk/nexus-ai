import { z } from "zod";

export type ErrorDetail = { path: string; message: string };

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: ErrorDetail[];

  constructor(code: string, status = 400, details?: ErrorDetail[]) {
    super(code);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return Response.json({ error: error.code, ...(error.details ? { details: error.details } : {}) }, { status: error.status });
  }
  console.error("Unhandled API error", error);
  return Response.json({ error: "INTERNAL_ERROR" }, { status: 500 });
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError("INVALID_JSON", 400);
  }
}

export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues.map(issue => ({ path: issue.path.map(String).join("."), message: issue.message }));
    throw new ApiError("INVALID_INPUT", 400, details);
  }
  return result.data as z.output<S>;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.code;
  if (error instanceof Error && error.message) return error.message.slice(0, 500);
  return "UNKNOWN_ERROR";
}

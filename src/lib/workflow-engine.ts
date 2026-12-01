import { z } from "zod";
import { ApiError, errorMessage } from "./http";

/**
 * Pure workflow execution logic. A workflow definition is `{ steps: [...] }` where each step is either
 * a string or `{ type: "ai" | "approval", name?, instruction? }`. A string is an AI instruction,
 * except the single word "approval" (or "approve"), which pauses the run for sign-off.
 */

export const MAX_STEPS = 20;
const MAX_OUTPUT_CHARS = 20_000;
const MAX_CONTEXT_CHARS = 4_000;

export type StepType = "ai" | "approval";
export type StepStatus = "pending" | "waiting" | "completed" | "failed" | "rejected";
export type RunStatus = "running" | "waiting_approval" | "completed" | "failed" | "rejected";
export type RunStep = {
  id: string;
  name: string;
  type: StepType;
  instruction?: string;
  status: StepStatus;
  output?: string;
  error?: string;
  decidedBy?: string;
  finishedAt?: string;
};
export type RunState = { status: RunStatus; steps: RunStep[]; currentStep: number; error: string | null };
export type RunContext = { workflowName: string; input: string };
export type StepExecutor = (prompt: string) => Promise<string>;

const stepSchema = z.union([
  z.string().trim().min(1).max(4000),
  z.object({
    type: z.enum(["ai", "approval"]),
    name: z.string().trim().min(1).max(120).optional(),
    instruction: z.string().trim().min(1).max(4000).optional(),
  }),
]);
const definitionSchema = z.object({ steps: z.array(stepSchema).max(MAX_STEPS).optional() });

function shorten(text: string): string {
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

/** Validates a workflow definition and returns its steps ready to run. Throws INVALID_DEFINITION. */
export function planSteps(definition: unknown): RunStep[] {
  const parsed = definitionSchema.safeParse(definition ?? {});
  if (!parsed.success) {
    const details = parsed.error.issues.map(issue => ({ path: issue.path.map(String).join("."), message: issue.message }));
    throw new ApiError("INVALID_DEFINITION", 400, details);
  }
  return (parsed.data.steps ?? []).map((step, index): RunStep => {
    const id = `step-${index + 1}`;
    if (typeof step === "string") {
      if (/^(approve|approval)$/i.test(step)) return { id, name: "Approval", type: "approval", status: "pending" };
      return { id, name: shorten(step), type: "ai", instruction: step, status: "pending" };
    }
    if (step.type === "approval") return { id, name: step.name ?? "Approval", type: "approval", status: "pending" };
    if (!step.instruction) {
      throw new ApiError("INVALID_DEFINITION", 400, [{ path: `steps.${index}.instruction`, message: "AI steps need an instruction." }]);
    }
    return { id, name: step.name ?? shorten(step.instruction), type: "ai", instruction: step.instruction, status: "pending" };
  });
}

export function buildStepPrompt(context: RunContext, steps: RunStep[], index: number): string {
  const earlier = steps
    .slice(0, index)
    .filter(step => step.type === "ai" && step.output)
    .map(step => `[${step.id}] ${step.name}\n${(step.output ?? "").slice(0, MAX_CONTEXT_CHARS)}`);
  return [
    `Workflow: ${context.workflowName}`,
    `You are executing step ${index + 1} of ${steps.length}.`,
    `Instruction for this step:\n${steps[index].instruction ?? ""}`,
    `Workflow input:\n${context.input || "(none provided)"}`,
    `Results of earlier steps:\n${earlier.length ? earlier.join("\n\n") : "(none)"}`,
    "Respond with the result of this step only.",
  ].join("\n\n");
}

/**
 * Runs steps from `currentStep` until the run completes, fails, or reaches an approval step.
 * Returns a new state and never throws for executor failures.
 */
export async function advanceRun(state: RunState, context: RunContext, execute: StepExecutor): Promise<RunState> {
  const next: RunState = structuredClone(state);
  next.status = "running";
  next.error = null;
  while (next.currentStep < next.steps.length) {
    const step = next.steps[next.currentStep];
    if (step.type === "approval") {
      step.status = "waiting";
      next.status = "waiting_approval";
      return next;
    }
    try {
      const output = await execute(buildStepPrompt(context, next.steps, next.currentStep));
      step.status = "completed";
      step.output = output.slice(0, MAX_OUTPUT_CHARS);
      step.finishedAt = new Date().toISOString();
      next.currentStep += 1;
    } catch (error) {
      step.status = "failed";
      step.error = errorMessage(error);
      step.finishedAt = new Date().toISOString();
      next.status = "failed";
      next.error = `Step ${next.currentStep + 1} failed: ${step.error}`;
      return next;
    }
  }
  next.status = "completed";
  return next;
}

/** Applies an approval decision to a run that is waiting. Throws CONFLICT when the run is not waiting. */
export function applyDecision(state: RunState, decision: "approve" | "reject", userId: string): RunState {
  const next: RunState = structuredClone(state);
  const step = next.steps[next.currentStep];
  if (next.status !== "waiting_approval" || !step || step.type !== "approval") throw new ApiError("CONFLICT", 409);
  step.decidedBy = userId;
  step.finishedAt = new Date().toISOString();
  if (decision === "reject") {
    step.status = "rejected";
    next.status = "rejected";
    return next;
  }
  step.status = "completed";
  next.currentStep += 1;
  next.status = "running";
  return next;
}

export function isFinished(status: RunStatus): boolean {
  return status === "completed" || status === "failed" || status === "rejected";
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { advanceRun, applyDecision, planSteps, type RunState } from "./workflow-engine";

const context = { workflowName: "Purchase order review", input: "PO-1001" };

function newRun(steps: unknown[]): RunState {
  return { status: "running", steps: planSteps({ steps }), currentStep: 0, error: null };
}

test("planSteps treats plain lines as AI steps and the word approval as a pause", () => {
  const steps = planSteps({ steps: ["Extract totals", " Approval ", { type: "ai", name: "Summary", instruction: "Summarise" }] });
  assert.deepEqual(
    steps.map(step => [step.type, step.name]),
    [
      ["ai", "Extract totals"],
      ["approval", "Approval"],
      ["ai", "Summary"],
    ],
  );
});

test("planSteps rejects an AI step without an instruction", () => {
  assert.throws(() => planSteps({ steps: [{ type: "ai" }] }), { code: "INVALID_DEFINITION" });
});

test("a run pauses at an approval step, then resumes and passes earlier results forward", async () => {
  const prompts: string[] = [];
  const execute = async (prompt: string) => {
    prompts.push(prompt);
    return `result ${prompts.length}`;
  };
  const start = newRun(["Extract", "approval", "Summarise"]);

  const paused = await advanceRun(start, context, execute);
  assert.equal(paused.status, "waiting_approval");
  assert.equal(paused.currentStep, 1);
  assert.equal(prompts.length, 1);
  assert.equal(start.steps[0].status, "pending", "the input state must not be mutated");

  const finished = await advanceRun(applyDecision(paused, "approve", "user-1"), context, execute);
  assert.equal(finished.status, "completed");
  assert.deepEqual(
    finished.steps.map(step => step.status),
    ["completed", "completed", "completed"],
  );
  assert.equal(finished.steps[1].decidedBy, "user-1");
  assert.match(prompts[1], /result 1/);
});

test("rejecting ends the run, and a decision on a run that is not waiting conflicts", async () => {
  const paused = await advanceRun(newRun(["approval", "Summarise"]), context, async () => "unused");
  const rejected = applyDecision(paused, "reject", "user-1");
  assert.equal(rejected.status, "rejected");
  assert.equal(rejected.steps[0].status, "rejected");
  assert.throws(() => applyDecision(rejected, "approve", "user-1"), { code: "CONFLICT" });
});

test("a failing step fails the run and later steps do not execute", async () => {
  let calls = 0;
  const failed = await advanceRun(newRun(["First", "Second"]), context, async () => {
    calls += 1;
    throw new Error("provider unavailable");
  });
  assert.equal(failed.status, "failed");
  assert.equal(calls, 1);
  assert.equal(failed.steps[0].status, "failed");
  assert.equal(failed.steps[1].status, "pending");
  assert.match(failed.error ?? "", /Step 1 failed: provider unavailable/);
});

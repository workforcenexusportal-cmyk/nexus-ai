import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateCost, parsePricing, summarize } from "./usage";

test("estimateCost prices by exact model, then longest prefix, and is zero for unknown models", () => {
  const pricing = { "gpt-4o": { input: 2.5, output: 10 }, "gpt-4o-mini": { input: 0.15, output: 0.6 } };
  assert.equal(estimateCost("gpt-4o-mini", 1_000_000, 1_000_000, pricing), 0.75);
  assert.equal(estimateCost("gpt-4o-mini-2024-07-18", 2_000_000, 0, pricing), 0.3);
  assert.equal(estimateCost("gpt-4o-2024-08-06", 0, 100_000, pricing), 1);
  assert.equal(estimateCost("some-other-model", 1_000_000, 1_000_000, pricing), 0);
});

test("parsePricing keeps well-formed entries and ignores everything else", () => {
  assert.deepEqual(parsePricing('{"a":{"input":1,"output":2},"b":{"input":"1"},"c":null}'), { a: { input: 1, output: 2 } });
  assert.deepEqual(parsePricing("not json"), {});
  assert.deepEqual(parsePricing(undefined), {});
});

test("summarize totals usage overall and per model, most expensive first", () => {
  const { totals, byModel } = summarize([
    { model: "small", inputTokens: 100, outputTokens: 10, estimatedCost: 0.001 },
    { model: "large", inputTokens: 200, outputTokens: 20, estimatedCost: 0.02 },
    { model: "small", inputTokens: 300, outputTokens: 30, estimatedCost: 0.003 },
  ]);
  assert.deepEqual(totals, { requests: 3, inputTokens: 600, outputTokens: 60, estimatedCost: 0.024 });
  assert.deepEqual(byModel, [
    { model: "large", requests: 1, inputTokens: 200, outputTokens: 20, estimatedCost: 0.02 },
    { model: "small", requests: 2, inputTokens: 400, outputTokens: 40, estimatedCost: 0.004 },
  ]);
});

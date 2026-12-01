import assert from "node:assert/strict";
import { test } from "node:test";
import { chunkText, cosineSimilarity, rankBySimilarity } from "./knowledge-text";

test("chunkText returns nothing for blank text and one chunk for short text", () => {
  assert.deepEqual(chunkText("  \n "), []);
  assert.deepEqual(chunkText("A short note."), ["A short note."]);
});

test("chunkText keeps chunks within the size limit, overlaps neighbours and loses no text", () => {
  const sentences = Array.from({ length: 120 }, (_, index) => `Sentence number ${index} describes one maintenance check.`);
  const text = sentences.join(" ");
  const chunks = chunkText(text, 400, 60);

  assert.ok(chunks.length > 5);
  for (const chunk of chunks) assert.ok(chunk.length <= 400, `chunk of ${chunk.length} characters exceeds the limit`);
  for (const sentence of sentences) assert.ok(chunks.some(chunk => chunk.includes(sentence)), `missing: ${sentence}`);
  for (let index = 1; index < chunks.length; index += 1) {
    const sharedStart = chunks[index].slice(0, 20);
    assert.ok(chunks[index - 1].includes(sharedStart), "consecutive chunks should overlap");
  }
});

test("cosineSimilarity handles identical, orthogonal and mismatched vectors", () => {
  assert.ok(Math.abs(cosineSimilarity([1, 2, 3], [2, 4, 6]) - 1) < 1e-12);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([1, 0], [1, 0, 0]), 0);
  assert.equal(cosineSimilarity([0, 0], [1, 1]), 0);
});

test("rankBySimilarity returns the closest items first and respects the limit", () => {
  const items = [
    { name: "far", vector: [0, 1] },
    { name: "near", vector: [1, 0.1] },
    { name: "exact", vector: [1, 0] },
  ];
  const ranked = rankBySimilarity([1, 0], items, item => item.vector, 2);
  assert.deepEqual(
    ranked.map(entry => entry.item.name),
    ["exact", "near"],
  );
});

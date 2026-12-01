import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPassword, verifyPassword } from "./password";

test("a hashed password verifies only against the same password", async () => {
  const hash = await hashPassword("correct horse battery staple");
  assert.match(hash, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(await verifyPassword("correct horse battery staple", hash), true);
  assert.equal(await verifyPassword("wrong password", hash), false);
  assert.notEqual(await hashPassword("correct horse battery staple"), hash, "each hash uses a fresh salt");
});

test("verifyPassword rejects missing or malformed stored hashes", async () => {
  assert.equal(await verifyPassword("anything", null), false);
  assert.equal(await verifyPassword("anything", "plaintext"), false);
  assert.equal(await verifyPassword("", "scrypt$00$00"), false);
});

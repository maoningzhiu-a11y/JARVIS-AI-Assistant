import test from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword, verifyPassword, createSessionToken, hashSessionToken
} from "../src/auth.mjs";

test("passwords are salted and never stored in plaintext", async () => {
  const first = await hashPassword("correct-horse-battery-42");
  const second = await hashPassword("correct-horse-battery-42");
  assert.equal(first.algorithm, "PBKDF2-SHA256");
  assert.equal(first.iterations, 310000);
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.hash, "correct-horse-battery-42");
  assert.equal(await verifyPassword("correct-horse-battery-42", first), true);
  assert.equal(await verifyPassword("wrong-password-123", first), false);
});

test("weak passwords are rejected", async () => {
  await assert.rejects(() => hashPassword("short"), /12 至 256/);
});

test("session tokens are cryptographically random and only their hash is stored", async () => {
  const first = createSessionToken();
  const second = createSessionToken();
  assert.notEqual(first, second);
  assert.ok(first.length >= 40);
  const digest = await hashSessionToken(first);
  assert.notEqual(digest, first);
  assert.equal(await hashSessionToken(first), digest);
  await assert.rejects(() => hashSessionToken("tiny"));
});

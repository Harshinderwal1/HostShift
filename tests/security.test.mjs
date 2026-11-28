import assert from "node:assert/strict";
import test from "node:test";
import { scryptSync } from "node:crypto";
import { passwordParts, verifyPassword } from "../src/lib/password.mjs";
import { consumeRateLimit, isSameOriginMutation, readJsonBody } from "../src/lib/security.mjs";

test("password hashing uses Argon2id and verifies correct and incorrect passwords", async () => {
  const generated = await passwordParts("correct horse battery staple");
  assert.equal(generated.algorithm, "argon2id");
  assert.equal(await verifyPassword("correct horse battery staple", generated.salt, generated.hash, generated.algorithm), true);
  assert.equal(await verifyPassword("wrong password", generated.salt, generated.hash, generated.algorithm), false);
});

test("legacy scrypt hashes remain verifiable for sign-in migration", async () => {
  const salt = "aabbccddeeff00112233445566778899";
  const hash = scryptSync("legacy password", salt, 64).toString("hex");
  assert.equal(await verifyPassword("legacy password", salt, hash), true);
  assert.equal(await verifyPassword("wrong password", salt, hash), false);
});

test("bounded JSON reader accepts an object within the configured size", async () => {
  const request = new Request("https://shift.example/api/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "worker" }),
  });
  assert.deepEqual(await readJsonBody(request), { ok: true, value: { name: "worker" } });
});

test("bounded JSON reader rejects declared and streamed oversized bodies", async () => {
  const declared = new Request("https://shift.example/api/test", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": "100" },
    body: "{}",
  });
  assert.deepEqual(await readJsonBody(declared, 8), { ok: false, status: 413, message: "Request body is too large." });

  const streamed = new Request("https://shift.example/api/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("{\"x\":12345}")); controller.close(); } }),
    duplex: "half",
  });
  assert.deepEqual(await readJsonBody(streamed, 8), { ok: false, status: 413, message: "Request body is too large." });
});

test("bounded JSON reader rejects non-object and non-JSON bodies", async () => {
  const arrayBody = new Request("https://shift.example/api/test", {
    method: "POST", headers: { "content-type": "application/json" }, body: "[]",
  });
  assert.equal((await readJsonBody(arrayBody)).ok, false);

  const formBody = new Request("https://shift.example/api/test", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "x=1",
  });
  assert.deepEqual(await readJsonBody(formBody), { ok: false, status: 415, message: "Content-Type must be application/json." });
});

test("mutations require an exact same-origin Origin header", () => {
  assert.equal(isSameOriginMutation(new Request("https://shift.example/api/test", {
    method: "POST", headers: { origin: "https://shift.example" },
  })), true);
  assert.equal(isSameOriginMutation(new Request("https://shift.example/api/test", {
    method: "POST", headers: { origin: "https://attacker.example", "x-forwarded-host": "attacker.example" },
  })), false);
  assert.equal(isSameOriginMutation(new Request("https://shift.example/api/test", { method: "POST" })), false);
});

test("rate limiter counts attempts and bounds key growth", () => {
  const windows = new Map();
  assert.equal(consumeRateLimit(windows, "account", 2, 1000, 100), true);
  assert.equal(consumeRateLimit(windows, "account", 2, 1000, 101), true);
  assert.equal(consumeRateLimit(windows, "account", 2, 1000, 102), false);
  consumeRateLimit(windows, "other", 2, 1000, 103, 1);
  assert.equal(windows.size, 1);
  assert.equal(consumeRateLimit(windows, "account", 2, 1000, 1200), true);
});

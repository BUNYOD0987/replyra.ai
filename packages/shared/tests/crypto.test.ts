import { beforeAll, expect, test } from "bun:test";
import { decryptSecret, encryptSecret, generateWebhookSecret } from "../src";

beforeAll(() => {
  process.env.ENCRYPTION_KEY = "0".repeat(64); // 32 zero bytes (hex)
});

test("encrypt→decrypt round-trips", () => {
  const secret = "123456:ABC-telegram-token";
  const enc = encryptSecret(secret);
  expect(enc).not.toContain(secret);
  expect(decryptSecret(enc)).toBe(secret);
});

test("ciphertext differs each call (random IV)", () => {
  expect(encryptSecret("x")).not.toBe(encryptSecret("x"));
});

test("tampered ciphertext throws", () => {
  const enc = encryptSecret("secret");
  const [iv, tag, data] = enc.split(":");
  const bad = `${iv}:${tag}:${data.slice(0, -2)}00`;
  expect(() => decryptSecret(bad)).toThrow();
});

test("webhook secret is 64 hex chars", () => {
  expect(generateWebhookSecret()).toMatch(/^[0-9a-f]{64}$/);
});

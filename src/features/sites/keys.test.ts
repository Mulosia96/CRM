import { expect, test } from "vitest";
import { generateSiteKey, hashSiteKey } from "./keys";

test("key has the crm_site_ prefix and 43 random chars", () =>
  expect(generateSiteKey().key).toMatch(/^crm_site_[A-Za-z0-9_-]{43}$/));

test("hash is sha256 hex and stable", () => {
  expect(hashSiteKey("crm_site_x")).toBe(hashSiteKey("crm_site_x"));
  expect(hashSiteKey("crm_site_x")).toMatch(/^[0-9a-f]{64}$/);
});

test("prefix is the first 12 chars and the hash matches the key", () => {
  const k = generateSiteKey();
  expect(k.prefix).toBe(k.key.slice(0, 12));
  expect(k.hash).toBe(hashSiteKey(k.key));
});

test("two keys are never the same", () =>
  expect(generateSiteKey().key).not.toBe(generateSiteKey().key));

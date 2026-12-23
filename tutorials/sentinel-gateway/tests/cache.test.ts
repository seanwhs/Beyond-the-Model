/**
 * Cache tests: tenant isolation, normalization, TTL, statistics.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { TenantCache } from "../src/cache.js";

test("set/get round-trip within one tenant", () => {
  const cache = new TenantCache(300);
  cache.set("tenant-a", "Where is my order?", "answer-a", "model-1");
  const hit = cache.get("tenant-a", "Where is my order?");
  assert.ok(hit);
  assert.equal(hit?.answer, "answer-a");
});

test("the same text in another tenant is a MISS (isolation by key)", () => {
  const cache = new TenantCache(300);
  cache.set("tenant-a", "Where is my order?", "answer-a", "model-1");
  assert.equal(cache.get("tenant-b", "Where is my order?"), undefined);
});

test("normalization makes punctuation and casing irrelevant", () => {
  const cache = new TenantCache(300);
  cache.set("tenant-a", "Where is my order ORD-1042?!", "answer", "model-1");
  assert.ok(cache.get("tenant-a", "where is my order ord-1042"));
});

test("expired entries are lazily evicted on read", () => {
  const cache = new TenantCache(300);
  const t0 = 1_000_000;
  cache.set("tenant-a", "hello", "answer", "model-1", 60, t0);
  assert.ok(cache.get("tenant-a", "hello", t0 + 30_000), "still inside the 60s TTL");
  assert.equal(cache.get("tenant-a", "hello", t0 + 61_000), undefined, "must expire after TTL");
});

test("stats count hits and misses", () => {
  const cache = new TenantCache(300);
  cache.set("tenant-a", "q", "a", "m");
  cache.get("tenant-a", "q");
  cache.get("tenant-a", "q");
  cache.get("tenant-a", "unknown");
  assert.deepEqual(cache.stats, { hits: 2, misses: 1 });
});

test("empty answers are never cached", () => {
  const cache = new TenantCache(300);
  cache.set("tenant-a", "q", "   ", "m");
  assert.equal(cache.get("tenant-a", "q"), undefined);
});

test("invalidateTenant clears only that tenant", () => {
  const cache = new TenantCache(300);
  cache.set("tenant-a", "q", "a-a", "m");
  cache.set("tenant-b", "q", "a-b", "m");
  assert.equal(cache.invalidateTenant("tenant-a"), 1);
  assert.equal(cache.get("tenant-a", "q"), undefined);
  assert.ok(cache.get("tenant-b", "q"));
});

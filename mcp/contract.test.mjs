import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { outcome, toolError } from "../src/mcp/outcome.ts";

test("MCP distinguishes failures, uncertain writes, queued work and success", () => {
  for (const value of [
    null,
    undefined,
    false,
    "invalid",
    "stale",
    "private",
    "unrecognized",
    { error: "changed" },
    { ok: false },
    { sent: false, draft: "private draft" },
    {
      result: "error",
      message: "internal detail",
      details: "provider exception",
    },
  ]) {
    const { state, result } = outcome(value);
    assert.equal(state, "rejected");
    const error = toolError(result.message, result.error);
    assert.equal(error.isError, true);
    assert.deepEqual(error.structuredContent, result);
    assert.doesNotMatch(
      JSON.stringify(error),
      /internal detail|private draft|provider exception/,
    );
  }
  for (const value of ["review", "retry", { error: "retry" }])
    assert.equal(outcome(value).state, "needs_verification");
  assert.equal(outcome("preview").state, "preview");
  assert.equal(outcome("pending").state, "queued");
  for (const value of [
    "saved",
    "ready",
    "sent",
    "discarded",
    true,
    { sent: true },
    { result: "success" },
    [],
    { data: 0 },
    { error: null },
    { cartId: "a", saved: "v1", item: {}, each: {}, error: "size" },
  ])
    assert.deepEqual(outcome(value), { state: "completed", result: value });
});

test("MCP uses shared operations without importing routes or Next internals", () => {
  const base = new URL("../src/mcp/", import.meta.url);
  const files = readdirSync(base, { recursive: true })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => new URL(name, base));
  for (const file of [...files, new URL("./servers.mjs", import.meta.url)]) {
    const src = readFileSync(file, "utf8");
    assert.doesNotMatch(
      src,
      /from\s+["'](?:@\/(?:app|hooks)\/|(?:\.\.\/)+(?:src\/)?app\/|next\/dist\/)|new Request\(/,
      file.pathname,
    );
  }
});

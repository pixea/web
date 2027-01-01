import assert from "node:assert/strict";
import test from "node:test";
import { withPreview } from "../scripts/preview-link.mjs";

test("link matches the deployed branch and preserves the description", () => {
  const branch = "claude/vibrant-cannon-2qfzan";
  const host = "claude-vibrant-cannon-2qf-b8cfef20d8.pixea.sk";
  const line = `**Preview** · [${host}](https://${host}/)`;
  assert.equal(withPreview(branch), line);
  const original = "## Verification\r\n\r\n- [ ] Test\r\n";
  const updated = withPreview(branch, original);
  assert.equal(updated, line + "\n\n" + original);
  assert.equal(withPreview(branch, updated), updated);
});

test("skip branches excluded from feature previews", () => {
  for (const ref of ["main", "production", "dependabot/a", "renovate/a", "refs/heads/a"])
    assert.equal(withPreview(ref, "text"), "text");
});

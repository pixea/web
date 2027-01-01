import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { themes } from "@pixea/brand";
import { assets, drawnFrom } from "../scripts/brand.mjs";
import {
  contrast,
  pairs,
  workspacePairs,
} from "../src/components/shop/contrast.ts";

// The admin and the studio add a few colours of their own.
const workspace = readFileSync("src/components/workspace.css", "utf8");
const own = (selector) =>
  Object.fromEntries(
    [
      ...workspace
        .match(new RegExp(`^${selector} \\{([^}]*)\\}`, "m"))[1]
        .matchAll(/--([\w-]+): (#\w+);/g),
    ].map(([, name, value]) => [name, value]),
  );

for (const [theme, brand] of Object.entries(themes)) {
  const colors = { ...brand, ...own(theme === "dark" ? "\\.dark" : ":root") };
  test(`shop colours stay readable in ${theme} mode`, () => {
    for (const [text, ground] of [...pairs, ...workspacePairs]) {
      const ratio = contrast(colors[text], colors[ground]);
      assert.ok(ratio >= 7, `${text} on ${ground} is ${ratio.toFixed(2)}`);
    }
    for (const ground of ["page", "surface"])
      assert.ok(
        contrast(colors.edge, colors[ground]) >= 3,
        "edge on " + ground,
      );
  });
}

test("logos and icons match the shared brand package", () => {
  for (const [from, to] of Object.entries(assets))
    assert.ok(
      readFileSync("node_modules/@pixea/brand/dist/" + from).equals(
        readFileSync("public/" + to),
      ),
      to + " is out of date. Run node scripts/brand.mjs.",
    );
});

test("emails carry the logos of the installed brand package", () => {
  assert.ok(
    readFileSync("src/emails/logo.ts", "utf8").includes(drawnFrom()),
    "Run node scripts/brand.mjs.",
  );
});

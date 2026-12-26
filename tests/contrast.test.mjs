import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { contrast, pairs } from "../src/components/shop/contrast.ts";

const css = readFileSync("src/components/shop/shop.css", "utf8");
const themes = [...css.matchAll(/^(?:\.dark )?\.radix-themes:has\(\.shop\) \{([^}]+)\}/gm)]
  .slice(0, 2)
  .map(([, body]) =>
    Object.fromEntries(
      [...body.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map(([, k, v]) => [k, v]),
    ),
  );

for (const [index, theme] of ["light", "dark"].entries())
  test(`shop colours stay readable in ${theme} mode`, () => {
    const colors = themes[index];
    for (const [text, ground] of pairs) {
      const ratio = contrast(colors[text], colors[ground]);
      assert.ok(ratio >= 7, `${text} on ${ground} is ${ratio.toFixed(2)}`);
    }
    for (const ground of ["page", "surface"])
      assert.ok(contrast(colors.edge, colors[ground]) >= 3, "edge on " + ground);
  });

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { faces, headingFont, openFonts, fonts } from "../src/studios/fonts.ts";
import { styleHints, theme } from "../src/studios/identity.ts";

test("the entire open catalogue ships with matching weights, both Latin subsets and copyright notices", () => {
  const imports = readFileSync("src/studios/font-faces.ts", "utf8");
  const licenses = readFileSync("public/studio-font-licenses.txt", "utf8");
  assert.ok(openFonts.length >= 18);
  assert.equal(new Set(fonts).size, fonts.length);
  for (const id of openFonts) {
    const pkg = "@fontsource/" + id;
    const source = "node_modules/" + pkg + "/";
    const { name } = faces[id];
    const { weight, family } = headingFont(id);
    assert.ok(family.startsWith('"' + name + '"'));
    assert.equal(
      JSON.parse(readFileSync(source + "package.json", "utf8")).license,
      "OFL-1.1",
    );
    assert.ok(
      licenses.includes(
        readFileSync(source + "LICENSE", "utf8")
          .split("\n")[0]
          .trim(),
      ),
    );
    for (const subset of ["latin", "latin-ext"]) {
      const file = subset + "-" + weight + ".css";
      assert.ok(imports.includes('"' + pkg + "/" + file + '"'));
      const css = readFileSync(source + file, "utf8");
      assert.ok(css.includes("font-family: '" + name + "'"));
      assert.ok(css.includes("font-weight: " + weight + ";"));
      assert.ok(css.includes("font-display: swap"));
      assert.ok(css.includes("unicode-range:"));
    }
    assert.equal(
      styleHints("h1 { font-family: '" + name + "', serif }").typography,
      id,
    );
  }
});
test("studio headings keep existing presets and cannot interpolate unknown CSS", () => {
  const font = (typography) =>
    theme({ typography, accent: null, background: null })["--studio-heading"];
  assert.equal(font("classic"), 'Georgia, "Times New Roman", serif');
  assert.equal(font("modern"), "var(--font-heading)");
  assert.equal(font("minimal"), "var(--font-body)");
  for (const value of [
    "__proto__",
    "constructor",
    "url(https://bad.invalid)",
    null,
  ]) {
    assert.equal(font(value), font("modern"));
  }
});
test("website hints prioritise actual heading declarations and resolve bounded custom properties", () => {
  const font = (css) => styleHints(css).typography;
  assert.equal(
    font("@font-face{font-family:Lora;src:url(example.woff2)}"),
    undefined,
  );
  assert.equal(
    font(
      'body {font-family:Inter} .hero-title{font-family: "DM Sans Variable",sans-serif} /* h1{font-family:Nunito} */',
    ),
    "dm-sans",
  );
  assert.equal(
    font(
      'h1{font-family:var(--title)}:root{--first: "Cormorant Garamond";--title:var(--first)} body{font-family:Inter}',
    ),
    "cormorant-garamond",
  );
  assert.equal(
    font('h2{font-family:var(--missing, "Space Grotesk")}'),
    "space-grotesk",
  );
  assert.equal(
    font(
      ":root{--a:var(--b);--b:var(--a)} h1{font-family:var(--a)}body{font-family:Nunito}",
    ),
    "nunito",
  );
  assert.equal(font("h1{font-family:not-inter, sans-serif}"), "modern");
  assert.equal(font("h1{font-family: url(https://evil.invalid)}"), undefined);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, globSync } from "node:fs";
import {
  attached,
  button,
  code,
  forApi,
  letter,
  link,
  muted,
  quote,
  rows,
  text,
} from "../src/emails/template.ts";
import { onlyLogo } from "./letter.mjs";

const nasty = `<b onclick="x">Tom & "Eva"</b>`;

test("every part of an email escapes what people wrote", () => {
  const html = letter({
    locale: "sk",
    title: nasty,
    preview: nasty,
    content:
      text(nasty) +
      muted(nasty) +
      quote(nasty + "\nline two") +
      code(nasty) +
      rows([{ name: nasty, detail: nasty, value: nasty }]) +
      button(nasty, "https://pixea.sk/?a=1&b=" + nasty) +
      link(nasty, "https://pixea.sk"),
    footer: nasty,
    links: [{ label: nasty, href: "mailto:a@example.invalid" }],
  });
  assert.doesNotMatch(html, /<b |onclick="/);
  assert.match(html, /a=1&amp;b=&lt;b/);
  assert.match(html, /<br>line two/);
  assert.match(html, /<html lang="sk">/);
  // Slovak law wants the sender in every business email.
  for (const part of ["D.MEDIA, s.r.o.", "Nemcovce 27", "36487708", "14342/P"])
    assert.ok(html.includes(part), part);
  onlyLogo({ html, attachments: forApi(attached) });
});

test("every email is built from the one template", () => {
  for (const file of globSync("{src,retention}/**/*.{ts,tsx,mjs}")) {
    const source = readFileSync(file, "utf8");
    if (
      // Components draw pages, emails come from plain modules.
      !file.endsWith(".tsx") &&
      file !== "src/emails/template.ts"
    )
      assert.doesNotMatch(source, /<html|<!doctype/i, file);
    if (/from: "Pixea </.test(source))
      assert.match(source, /\/template"|\/template\.ts"/, file);
  }
});

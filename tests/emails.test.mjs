import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, globSync } from "node:fs";
import {
  attached,
  button,
  code,
  forApi,
  contactLine,
  letter,
  link,
  muted,
  quote,
  rows,
  text,
} from "../src/emails/template.ts";
import { contactLinks, defaults } from "../src/lib/shop-details.ts";
import { onlyLogo } from "./letter.mjs";

const nasty = `<b onclick="x">Tom & "Eva"</b>`;

test("every part of an email escapes what people wrote", () => {
  const html = letter({
    shop: defaults,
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
  const card = html.slice(html.indexOf('class="card"'), html.indexOf('class="legal"'));
  assert.ok(card.includes("Tom &amp;"), "card still holds the message");
  assert.doesNotMatch(card, /D\.MEDIA, s\.r\.o\.|Nemcovce 27|36487708|14342\/P/);
  assert.ok(html.indexOf('class="legal"') > html.indexOf('class="card"'));
  assert.match(html, /class="legal"[\s\S]*text-align:center/);
  onlyLogo({ html, attachments: forApi(attached) });
});

test("every letter keeps the centered imprint below the card", () => {
  for (const options of [
    { locale: "sk", title: "Code", content: text("Body"), footer: "Private" },
    { locale: "en", title: "Order", content: text("Body"), links: [{ label: "Help", href: "https://pixea.sk" }] },
    { locale: "sk", title: "Staff", content: text("Body") },
    {
      locale: "en",
      title: "Reminders stopped",
      content: text("You will not get more reminders."),
      page: true,
    },
  ]) {
    const html = letter({ shop: defaults, ...options });
    const card = html.slice(html.indexOf('class="card"'), html.indexOf('class="legal"'));
    for (const part of ["D.MEDIA, s.r.o.", "Nemcovce 27", "36487708", "14342/P"])
      assert.ok(html.includes(part), options.title + " " + part);
    assert.doesNotMatch(card, /D\.MEDIA, s\.r\.o\.|36487708/);
    assert.ok(html.indexOf('class="legal"') > html.indexOf('class="card"'), options.title);
    assert.match(html, /class="legal"[\s\S]*align="center"[\s\S]*text-align:center/);
  }
});

test("contact links are labeled, and a bare contact block gets a heading", () => {
  const help = contactLinks(defaults, "sk");
  const bare = letter({
    shop: defaults,
    locale: "sk",
    title: "Faktúra",
    content: text("Doklady sú pripravené."),
    links: help,
  });
  assert.match(bare, /Kontakt/);
  assert.match(bare, /e: <a class="link" href="mailto:info@pixea\.sk"/);
  assert.match(bare, /tel\.: <a class="link" href="tel:\+421917689801"/);
  assert.equal(contactLine(help), "e: info@pixea.sk · tel.: 0917 689 801");

  const asked = letter({
    shop: defaults,
    locale: "en",
    title: "Order",
    content: text("Body"),
    footer: "Questions about this order?",
    links: contactLinks(defaults, "en"),
  });
  assert.match(asked, /Questions about this order\?/);
  assert.doesNotMatch(asked, />Contact</);
  assert.match(asked, /e: <a class="link" href="mailto:info@pixea\.sk"/);
  assert.match(asked, /tel\.: <a class="link" href="tel:\+421917689801"/);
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

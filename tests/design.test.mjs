import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(path, "utf8");
const pages = "src/app/[[]locale]/";
const messages = Object.fromEntries(
  ["en", "sk"].map((locale) => [
    locale,
    JSON.parse(read(`messages/${locale}.json`)),
  ]),
);

test("the shop and the design preview render the same screens", () => {
  for (const [part, live, preview] of [
    ["home-view", "page.tsx", "design/home/screen.tsx"],
    ["product-view", "product/[slug]/page.tsx", "design/product/page.tsx"],
    ["print-editor", "order/item/[id]/form.tsx", "design/photos/page.tsx"],
    ["order-line", "order/items.tsx", "design/order/page.tsx"],
    ["checkout-form", "order/checkout.tsx", "design/order/page.tsx"],
  ])
    for (const page of [live, preview])
      assert.ok(
        read("src/app/[locale]/" + page).includes(`components/shop/${part}"`),
        `${page} should use ${part}`,
      );
});

test("pages take their colours from the design tokens", () => {
  const stock =
    /\b(?:bg|text|border|ring|from|via|to)-(?:slate|zinc|neutral|stone|orange|amber|lime|emerald|teal|cyan|sky|indigo|violet|purple|fuchsia|rose)-\d/;
  const files = globSync(pages + "**/*.tsx").filter(
    (file) => !file.endsWith("social.tsx"),
  );
  assert.ok(files.length > 20);
  for (const file of files) {
    const code = read(file);
    assert.doesNotMatch(code, stock, file);
    // A photographer's own accent is data, not part of our design.
    if (!file.endsWith("studio.tsx"))
      assert.doesNotMatch(code, /["[]#[0-9a-f]{3,8}\b/i, file);
  }
});

test("the admin and the studio use the shared look", () => {
  const files = globSync(
    pages +
      "{dashboard,orders,products,users,rewards,margin,settings,materials,gallery/manage}/**/*.tsx",
  );
  assert.ok(files.length > 40);
  for (const file of files) {
    const code = read(file);
    const radix =
      code.match(/import \{([^}]*)\} from "@radix-ui\/themes"/)?.[1] ?? "";
    // Use Action, IconAction, Status, PageHeading and Card instead.
    assert.doesNotMatch(
      radix,
      /\b(?:Button|IconButton|Badge|Callout|Heading)\b/,
      file,
    );
  }
});

test("both languages have every text the app asks for", () => {
  const keys = (value, path = "") =>
    typeof value === "string"
      ? [path]
      : Object.entries(value).flatMap(([key, inner]) =>
          keys(inner, path + "." + key),
        );
  assert.deepEqual(keys(messages.en).sort(), keys(messages.sk).sort());
  for (const file of globSync("src/**/*.tsx"))
    for (const [, name] of read(file).matchAll(/Translations\("([^"]+)"\)/g))
      assert.ok(
        name.split(".").reduce((all, key) => all?.[key], messages.en),
        `${name} is missing, used in ${file}`,
      );
});

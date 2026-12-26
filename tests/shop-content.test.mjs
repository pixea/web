import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { approvedPage, contactDetails } from "../src/lib/shop-content.ts";

test("only approved, supported content is published", () => {
  assert.equal(approvedPage(), null);
  assert.equal(approvedPage({ approved: false, markdown: "draft" }), null);
  for (const markdown of [
    "  ",
    "<script>alert(1)</script>",
    "One <b>two</b>",
    "[X](javascript:alert(1))",
    "## [X](data:text/html,test)",
    "- **[X](//example.com)**",
    "![X](https://example.com/image.jpg)",
  ]) {
    assert.equal(approvedPage({ approved: true, markdown }), null);
  }
  const page = approvedPage({
    approved: true,
    markdown:
      "## Print sizes\n\n*Paper* & **canvas**\n\n- A4\n- [A5](https://example.com/a5)",
  });
  assert.equal(
    renderToStaticMarkup(page),
    '<h2>Print sizes</h2><p><em>Paper</em> &amp; <strong>canvas</strong></p><ul><li>A4</li><li><a href="https://example.com/a5">A5</a></li></ul>',
  );
});

test("omit absent or invalid contact methods independently", () => {
  assert.deepEqual(contactDetails({ email: "hello@example.com", phone: "" }), {
    email: "hello@example.com",
    phone: null,
  });
  assert.deepEqual(
    contactDetails({ email: "a?b@example.com", phone: "+1 202 555 0142" }),
    {
      email: null,
      phone: "+1 202 555 0142",
    },
  );
});

test("the terms and privacy texts are complete in both languages", async () => {
  const { default: en } = await import("../content/en.json", {
    with: { type: "json" },
  });
  const { default: sk } = await import("../content/sk.json", {
    with: { type: "json" },
  });
  for (const page of ["terms", "privacy"]) {
    const count = [en, sk].map(({ [page]: { markdown } }) => {
      assert.ok(approvedPage({ approved: true, markdown }), page);
      assert.match(markdown, /D\.MEDIA, s\.r\.o\.[^]*36487708/);
      return markdown.match(/^## /gm).length;
    });
    assert.equal(count[0], count[1], page);
  }
});

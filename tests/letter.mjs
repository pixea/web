import assert from "node:assert/strict";

/** An email shows our two logos from its own attachments and loads nothing
 *  else, so opening it is never reported to anyone. */
export function onlyLogo({ html, attachments }) {
  const images = [...html.matchAll(/<img[^>]* src="([^"]*)"/g)];
  assert.deepEqual(
    images.map(([, src]) => src),
    ["cid:logo-light", "cid:logo-dark"],
  );
  assert.deepEqual(
    attachments.slice(0, 2).map((file) => "cid:" + file.content_id),
    images.map(([, src]) => src),
  );
  assert.doesNotMatch(html, /<script|url\(|@import/i);
}

/** The words of an email, with the columns of a row joined like in the text. */
export const words = (html) =>
  html.replace(/<br>|<\/td>\s*<td[^>]*>/g, " · ").replace(/<[^>]+>/g, "");

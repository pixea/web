# Storefront publishing

Keep approved copy in `en.json` and `sk.json`. Each page has a separate `approved` flag. Leave it false while editing. Set it to true only after the shop has signed off on that language. Unpublished pages are absent from navigation. Direct visits show a contact option.

Previews and local runs show unapproved text with a draft notice, so it can be reviewed in place. The live shop never does. Ordering stays paused there until `terms` and `privacy` are approved in the customer's language. Each order stores a fingerprint of the texts the customer agreed to and the time. The confirmation email carries the terms as an attachment.

Use Markdown paragraphs, headings, lists, emphasis and links with `https:`, `mailto:` or `tel:` destinations. Leave the page title to the layout. Unsupported content, including HTML, images and unsafe links, withholds the whole page.

Use only confirmed public details in `contact.json`. Enter the phone with its international prefix. An empty field hides that contact method.

The contact form delivers to the configured email in production only. Replies go to the customer's address. Each Cloudflare location allows five attempts per IP per minute. Use `browser/contact.mjs` to check delivery and retries with a local inbox. Branch previews never send the form to the shop.

Run `npm run check:storefront` before the release rehearsal. It reports missing or invalid fields by name. Verify the wording and contact destinations on the reviewed build.

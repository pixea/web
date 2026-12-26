# Storefront publishing

Keep approved copy in `en.json` and `sk.json`. Each page has a separate `approved` flag. Leave it false while editing. Set it to true only after the shop has signed off on that language. Unpublished pages are absent from navigation. Direct visits show a contact option.

Use Markdown paragraphs, headings, lists, emphasis and links with `https:`, `mailto:` or `tel:` destinations. Leave the page title to the layout. Unsupported content, including HTML, images and unsafe links, withholds the whole page.

Use only confirmed public details in `contact.json`. Enter the phone with its international prefix. An empty field hides that contact method.

Run `npm run check:storefront` before the release rehearsal. It reports missing or invalid fields by name. Verify the wording and contact destinations on the reviewed build.

# Order in a sentence · #161

A customer can describe an order as soon as the photos are selected. **Choose manually** opens the same editor without waiting for a reply. Examples fill the text field only. One submission makes at most one model request.

[Live Slovak test on a phone-sized screen](sk-live.jpg) · [Protected branch build](https://github.com/pixea/web/commit/58a792a653d29a57711fcb684aca1b086c1a7804)

“Nie tri, nakoniec prosím dve matné fotky 10 × 15 cm.” Luna returned two matte prints. Pixea quoted €0.60 from the preview catalog. The verified offer appeared in 2.14 seconds in Slovak and 3.01 seconds for an English request on desktop. These are single samples using synthetic images. Neither test placed an order.

The screenshots below use the built Worker in Chromium, a local test catalog and simulated Responses API replies.

| Step | Slovak | English |
| --- | --- | --- |
| Choose how to order | [Phone](sk-start.png) | [Desktop](en-start.png) |
| Write while 18 of 80 originals are uploaded | [Phone](sk-upload.png) | [Desktop](en-upload.png) |
| Review four matte prints and their price | [Phone](sk-choice.png) | [Desktop](en-choice.png) |
| Check a suggestion against a €10 print budget | [Phone](sk-idea.png) | |
| Clarify whether the quantity applies to each photo | | [Phone](en-clarify.png) |
| Continue manually with an editable comment | | [Phone](en-manual.png) |
| Read the comment alongside confirmed settings as staff | [Phone](staff-390.png) | [Desktop](staff-1280.png) |

## What goes to OpenAI

The server sends the submitted sentence, language, selection count, aggregate orientations including unknowns, and public catalog identifiers, sizes and options. The prompt asks for structured choices. It excludes original files, thumbnails, upload identifiers, filenames, account fields, EXIF data, private costs and formulas. Storage is disabled on the Responses request. Customers are asked to omit personal details. Contact details resembling an email address or phone number are rejected before submission.

Pixea rechecks the selection, catalog, print counts, resolution and price. An over-budget plan is discarded. The customer can edit applied choices. The shop verifies the price again on confirmation. New requests never retry automatically. A rejected or unavailable request is saved as a comment for manual review. Comments stay separate from production settings. When interpretation is disabled the editor offers manual controls and a comment immediately.

## Activation

Set only `OPENAI_API_KEY` on each Worker environment. Give protected previews a separate project key. The server defaults to [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) with low reasoning effort. Set the optional `OPENAI_ORDER_MODEL` secret only to override it with a tested Responses model supporting strict Structured Outputs and low effort. With no key or no rate limiter the editor opens manually. Production and previews each allow five submissions per IP per minute in separate namespaces. No migration is required.

A weekly read-only [check](../../../../../.github/workflows/order-model.yml) compares the default with the cost recommendation in the [OpenAI catalog](https://developers.openai.com/api/docs/models/). It fails if the page changes format or the recommendation changes. Run the synthetic cases before promoting a new default. Orders never fetch the catalog.

The Worker logs the outcome, language, model, batch size and elapsed request time. A credential or billing error writes an error event and pauses requests on that Worker instance for ten minutes. Ordinary throttling pauses it for thirty seconds. No prompts, server replies, user details or image references are logged by this handler.

## Reproduce the checks

Use Node 24, the [browser setup](../../../../../browser/README.md) and a local Worker build.

```sh
npm run cf:check
npm run test:cloudflare
PIXEA_REVIEW_EVIDENCE=1 node --test browser/instructions.mjs browser/staff.mjs
node scripts/compare-orders.mjs
```

The last command prepares 14 synthetic Slovak and English cases offline. After confirming project access, current model IDs, pricing and budget, `--live` runs each case once per configured variant. Set `PIXEA_ORDER_BENCHMARK` to a JSON array with `model`, `effort`, and the numeric prices in USD per million tokens for `input`, `cached` and `output`. Compare Luna at low and no reasoning with Sol on identical fixtures. The report groups accuracy, sample counts, median and p95 request durations and usage-based cost by model, effort, language and selection size. Small sample percentiles are exploratory.

The comparison, staff alert routing and production timing measurements require configured services. The synthetic checks verify application behavior and do not measure live model quality.

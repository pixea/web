# Order in a sentence · #161

An order has four steps: **Files**, **Print**, **Delivery** and **Review**. Customers first pick files or drop them on the page, and each file gets a number. They can also sign in on another device to use the same bag. In the next step one request describes the whole order and can refer to files by number. The header opens the full basket.

Three quick choices stay visible while the customer writes. Selecting one adds text to the draft, changing the choice replaces just that addition and tapping it again restores the draft. The customer can edit any wording. Only submitting sends a request. The privacy line expands to explain what OpenAI receives.

The answer becomes separate items with their files, settings and price. Size, finish and copies stay editable on each item, and the request stays visible for further changes. Files the request leaves out are listed as not printed. **Continue** confirms the displayed prices and opens **Delivery**. Changed prices or cart contents invalidate the quote.

Protected previews without shipping settings show example rates and allow review. The final order button is disabled. Production still requires configured shipping and approved terms.

[Live Slovak test on a phone-sized screen](sk-live.jpg) · [Protected branch build](https://github.com/pixea/web/commit/58a792a653d29a57711fcb684aca1b086c1a7804)

“Nie tri, nakoniec prosím dve matné fotky 10 × 15 cm.” Luna returned two matte prints. Pixea quoted €0.60 from the preview catalog. The verified offer appeared in 2.14 seconds in Slovak and 3.01 seconds for an English request on desktop. These are single samples using synthetic images. Neither test placed an order.

The screenshots below use the built Worker in Chromium, a local test catalog and simulated Responses API replies.

| Step | Slovak | English |
| --- | --- | --- |
| Select photos | [Phone](sk-picker.png) | [Desktop](en-picker.png) |
| Number the files as they upload | [Phone](sk-files.png) | [Desktop](en-files.png) |
| Write before the first upload finishes | [Phone](sk-while-uploading.png) | [Desktop](en-while-uploading.png) |
| Describe the order | [Phone](sk-start.png) | [Desktop](en-start.png) |
| Expand the note to see what goes to OpenAI | [Phone](sk-privacy.png) | [Desktop](en-privacy.png) |
| Write while 18 of 80 originals are uploaded | [Phone](sk-upload.png) | [Desktop](en-upload.png) |
| Review four matte prints and their price | [Phone](sk-choice.png) | [Desktop](en-choice.png) |
| Accept the quote and continue to Delivery | [Phone](sk-delivery.png) | [Desktop](en-delivery.png) |
| Check a suggestion against a €10 print budget | [Phone](sk-idea.png) | |
| Clarify whether the quantity applies to each photo | | [Phone](en-clarify.png) |
| Continue manually with an editable comment | | [Phone](en-manual.png) |
| Read the comment alongside confirmed settings as staff | [Phone](staff-390.png) | [Desktop](staff-1280.png) |
| Recover after the receipt response is lost | [Phone](sk-retry.jpg) | [Desktop](en-retry.jpg) |

The picker checks open a product link on a phone and the general order page on desktop. Both pause the upload, select matte paper manually, verify the saved choice after transfer and remove the last photo. The next selection opens the request field again. Both tests verify that the header opens the basket containing the selected photo.

The checkout test drops the response to an accepted order. A signed-in customer waits through the next cart update before retrying. The retry opens the original receipt and the database contains one order. The guest test also checks that the price was reviewed again after a catalog change.

## What goes to OpenAI

The server sends the submitted sentence, language, selection count, aggregate orientations including unknowns, and public catalog identifiers, sizes and options. The prompt asks for structured choices. It excludes original files, thumbnails, upload identifiers, filenames, account fields, EXIF data, private costs and formulas. Storage is disabled on the Responses request. Customers are asked to omit personal details. Contact details resembling an email address or phone number are rejected before submission.

Pixea rechecks the selection, catalog, print counts, resolution and price. An over-budget plan is discarded. The customer can edit applied choices. The shop verifies the price again on confirmation. New requests never retry automatically. A rejected or unavailable request is saved as a comment for manual review. Comments stay separate from production settings. When interpretation is disabled the editor offers manual controls and a comment immediately.

## Activation

Set only `OPENAI_API_KEY` on each Worker environment. Give protected previews a separate project key. The server defaults to [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) with low reasoning effort. Set the optional `OPENAI_ORDER_MODEL` secret only to override it with a tested Responses model supporting strict Structured Outputs and low effort. With no key or no rate limiter the editor opens manually. Production and previews each allow five submissions per IP per minute in separate namespaces. No migration is required.

A weekly read-only [check](../../../../../.github/workflows/order-model.yml) compares the default with the cost recommendation in the [OpenAI catalog](https://developers.openai.com/api/docs/models/). It fails if the page changes format or the recommendation changes. Run the synthetic cases before promoting a new default. Orders never fetch the catalog.

## Human trials and timing report

Use [dev.pixea.sk](https://dev.pixea.sk/sk/objednavka) for human testing. Try an ordinary order, a correction and an ambiguous quantity. Check whether the suggestion matches what you meant before you apply it. Try switching to manual settings during a slow upload. No purchase is needed. A decision to apply settings tells us about usage. Only the tester can say whether they were right.

Run `node scripts/order-report.mjs dev 7` to print the last seven days’ query for the Cloudflare Analytics Engine SQL API. Add `--read` with `CLOUDFLARE_ACCOUNT_ID` and a scoped analytics read token in the operator environment to run the query. The read token stays outside the Worker. Use `shop` for production, `branch` for other custom preview domains and `checks` for workers.dev deployments used by browser tests. These labels describe hostnames. A person visiting the automated test URL is counted under `checks`.

| Measurement | Interval |
| --- | --- |
| `examples` | Selecting files to the prompt and examples becoming usable |
| `upload` | Selecting files to the editor seeing the last pending file resolved |
| `openai` | Worker fetch to the OpenAI response body being read, including the network. The outcome distinguishes direct requests, ideas, clarification and failures. |
| `processing` | Provider processing time if OpenAI supplies that response header |
| `endpoint` | Submit to the browser receiving the interpretation, including the round trip, validation, catalog lookup and OpenAI |
| `quote` | Checking proposed choices against the uploaded selection and prices |
| `offer`, `idea` | Submit to the first reviewed price appearing on screen |
| `after_upload` | Wait for that price after upload, only for requests made during upload |
| `clarification`, `unavailable`, `fallback`, `stale`, `save_error` | Submit to the corresponding message or manual fallback appearing on screen |

Browser render timings use two animation frames after the UI changes. Background tabs can delay those callbacks. `skipped`, `abandoned`, `edited`, `applied` and the three `*_complete` counters record choices and progression from the editor to the bag. They describe the current editor visit. Completion does not imply checkout or payment. Count-only rows use −1 for time in raw SQL and blank times in the CLI.

In one protected automated test on `e8aeb1b`, OpenAI reported 1,187 ms of processing. The Worker measured a 1,913 ms round trip including that processing. The browser received the result after 2,008 ms and showed the verified quote at 2,198 ms. The price check took 167 ms. This single test demonstrates the measurement boundaries. Allow a few minutes for new points to appear in the report.

Read sample counts alongside weighted median and p95. The p95 is the time by which roughly 95% of the recorded events finished. Small samples are exploratory. Some stages overlap, and durations for different stages should not be added together. The server counts provider attempts even when the browser leaves. The browser sends timings on a best-effort basis, separately limited to 90 requests per minute per IP.

Cloudflare Analytics Engine retains events for [three months](https://developers.cloudflare.com/analytics/analytics-engine/limits/). Production and previews have separate datasets. Each point holds a source category, language, model, effort, batch range, stage, outcome and optional milliseconds. There are no customer, session, cart or file identifiers, IP addresses, URLs, text, photo contents or model replies in the points. Rate limiting uses the connection IP transiently. Browser events cannot set provider outcomes.

A billing or credential error is recorded separately from throttling and pauses new calls on that Worker instance for ten minutes. Throttling pauses calls for thirty seconds. Staff alert delivery is pending verification.

## Reproduce the checks

Use Node 24, the [browser setup](../../../../../browser/README.md) and a local Worker build.

```sh
npm run cf:check
npm run test:cloudflare
PIXEA_REVIEW_EVIDENCE=1 node --test browser/instructions.mjs browser/staff.mjs
node scripts/compare-orders.mjs
```

The last command prepares 14 synthetic Slovak and English cases offline. After confirming project access, current model IDs, pricing and budget, `--live` runs each case once per configured variant. Set `PIXEA_ORDER_BENCHMARK` to a JSON array with `model`, `effort`, and the numeric prices in USD per million tokens for `input`, `cached` and `output`. Compare Luna at low and no reasoning with Sol on identical fixtures. The report groups accuracy, sample counts, median and p95 request durations and usage-based cost by model, effort, language and selection size. Small sample percentiles are exploratory.

The comparative benchmark is deferred while people test Luna with low reasoning effort. Automated checks with simulated replies verify application behavior.

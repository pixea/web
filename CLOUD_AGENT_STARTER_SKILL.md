# Local testing guide

## First run

Use Node.js 24 and run `npm ci`. For interactive testing, follow [Run locally](README.md#run-locally) to generate a private `.env.local` and initialize D1. For automated tests alone, skip credentials and go directly to the checks below.

| Command | Result |
| --- | --- |
| `npm run db:migrate` | Applies pending D1 migrations locally. A second run reports no pending migrations. |
| `npm run dev` | Next.js at [localhost:3000](http://localhost:3000), using local bindings. |
| `npm run cf:preview` | Builds the app and runs it in local Workers at [localhost:8787](http://localhost:8787). |
| `npm start` | Starts the most recent Worker build without rebuilding. |
| `npm run email:dev` | Opens the React Email development server for template work. |

Use one app server at a time and keep cookies on `localhost`. Prefer the Worker preview for upload, proxy and authentication changes.

## Checks before handoff

```sh
npm run lint
npm run cf:check
npm run test:cloudflare
```

The dry run produces `.open-next/test-bundle/worker.js`. The tests also read the server action manifest under `.next/server`. If either is missing or stale, rerun `npm run cf:check`. The suite covers branch configuration, localized products and carts, concurrent cart edits, private single-part and multipart uploads, thumbnail generation, and sign-in against a local email sink.

For schema work, run `npm run db:generate` after editing `src/db/schema.ts`. Review the SQL and snapshot in `drizzle/d1/` together. Apply the migration locally and rerun the tests. The test database is separate from the interactive database.

## Browse a sample product

Fresh D1 databases have no products or users. To try the order flow, save this synthetic example as `.wrangler/sample-product.sql` after `npm run db:migrate`.

```sql
INSERT INTO product (id, name, slug, size, status, files, pricing, image)
VALUES (
  'local-print',
  '{"en":"Test print","sk":"Skúšobná tlač"}',
  '{"en":"photo-print","sk":"tlac-fotografii"}',
  '{"options":[{"dimensions":[100,150]}]}',
  'active',
  '{"piecePerFile":true}',
  '{"formula":"files.count * 2"}',
  'photo.jpg'
)
ON CONFLICT(id) DO NOTHING;
```

```sh
npx wrangler d1 execute DB --local --file .wrangler/sample-product.sql
```

1. Open `/en/product/photo-print` and `/sk/produkt/tlac-fotografii`. Both should display the product in the selected language.
2. Open `/en/order/selection` or `/sk/objednavka/vyber` and select the product. Upload `public/family.jpg` and `public/products/custom.jpg`. Refresh the item page and confirm both thumbnails remain visible.
3. Change the quantity and size, then check the cart in the other language. A private window should have an independent, empty cart.
4. Confirm signed-out users are redirected from `/en/users`, `/en/products` and `/en/orders`. The automated suite signs in with a simulated verification email and exercises authenticated multipart upload.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| No products are listed | Confirm that the local sample was inserted and has active status. An empty catalog is expected after migration alone. |
| D1 reports a missing table | Run `npm run db:migrate` from the same checkout that starts Wrangler. |
| Auth.js reports a missing secret | Check `.env.local` and any `.dev.vars` file. Restart the server after changing credentials. |
| Login email never arrives | Live sign-in needs a Resend key and an authorized sender. Use the local suite for verification without delivery. |
| AI product drafting is unavailable | The optional Google key is required only for this admin action. |
| The original uploaded without a thumbnail | Check the Images binding, file type and size. Unsupported or oversized files can still be downloaded by their cart owner. |
| Localized redirects differ between environments | Use `localhost` consistently for browser requests, cookies and server action origins. |

For a shared branch preview, use the [remote preview guide](README.md#remote-branch-previews). `npm run cf:branch` writes to Cloudflare and is separate from all local checks.

## Local browser journey

After `npm run cf:check`, run these commands from the repository root.

```sh
npm ci --prefix browser
(cd browser && npx playwright install chromium)
npm run test:journey
```

With a compatible Chromium already installed, skip the download and run
`CHROMIUM_PATH=/usr/bin/chromium npm run test:journey`. Each run starts a loopback
Worker with disposable D1, R2, Images, a bilingual product and a mail sink.
The Worker refuses external requests. No remote URL, credentials or existing
shop data are used.

The smoke test checks Slovak and English order entry, product selection,
a synthetic JPEG, its thumbnail after reload, and denial of the original
and preview in a second browser. Extend it as the editor (#15), checkout
(#12), receipt (#14), staff review (#85) and feedback (#88) land.

Run `npm run test:baseline` against the same bundle for 20 clean sessions
per locale and ten concurrent six-photo batches. It checks every first
response, object key, saved count and line price without retrying. Times
include local HTTP and Worker execution, not browser rendering or edge CPU.

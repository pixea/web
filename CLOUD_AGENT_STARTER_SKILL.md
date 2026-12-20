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
npm test
npm run cf:check
npm run test:cloudflare
```

The dry run produces `.open-next/test-bundle/worker.js`. The tests also read the server action manifest under `.next/server`. If either is missing or stale, rerun `npm run cf:check`. The suite covers branch configuration, localized products and carts, concurrent cart edits, private single-part and multipart uploads, thumbnail generation, and sign-in against a local email sink.

For schema work, run `npm run db:generate` after editing `src/db/schema.ts`. Review the SQL and snapshot in `drizzle/d1/` together. Apply the migration locally and rerun the tests. The test database is separate from the interactive database.

## Browser journeys

Use a fresh local D1 database and run `npm run db:sample` after applying migrations. This inserts two products and a test administrator. Never run this fixture against a shared database. For Worker tests, keep the generated Auth.js secret and the following values in an ignored .dev.vars file. Move .env.local out of the project before building as OpenNext can include local environment values in Worker bundles. The example IBAN is a test vector. Never transfer money to it.

```dotenv
AUTH_URL=http://localhost:8787
AUTH_RESEND_KEY=local-test
PIXEA_TEST_MAIL=1
PIXEA_STAFF_EMAIL=staff@example.test
PIXEA_BENEFICIARY=Test Merchant
PIXEA_IBAN=SK9611000000002918599669
PIXEA_DELIVERY='{"zbox":{"shipping":250,"cod":null},"pickup":{"shipping":300,"cod":90},"courier":{"shipping":399,"cod":100},"post":{"shipping":330,"cod":120}}'
```

With a loopback origin, test mail is written to the local log, including sign-in codes and links. Keep the log private and discard it after testing. Do not configure a live key for these runs.

```sh
npm run cf:check
npm start >.wrangler/journey.log 2>&1
```

In a second terminal, use Playwright Chromium or specify an installed Chromium binary through `CHROMIUM_PATH`.

```sh
PIXEA_MAIL_LOG=.wrangler/journey.log PIXEA_TEST_URL=http://localhost:8787 npm run test:e2e
```

The tests exercise guest uploads, individual quantities, transfer checkout, verification links, merging a saved cart, gallery downloads, payment on delivery, staff review, material costs, notifications and feedback. They write test orders and reward settings to local D1.

For manual checks, visit `/en/product/photo-print` and `/sk/produkt/tlac-fotografii`. Both should open the upload step with the correct product. Try changing individual quantities and switching between `/en/order` and `/sk/objednavka`. A separate private browser should start empty.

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

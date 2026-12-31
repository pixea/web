# Pixea browser tests

Run a check on demand after a **trusted push to pixea/web**. The browser uses the specific preview deployment returned by Cloudflare for that branch. It checks the repository, seven-character commit tag, deployment hostname, Access destination, D1 fingerprint, R2 bucket and preview mail binding before creating fixtures. A short tag is a freshness check. Confirm the full SHA on the upstream branch and its successful Workers Build first.

| Suite | Checks |
| --- | --- |
| `smoke` | Slovak mobile and English desktop carts, language, layout width, product selection and item editor. Requires an active product. |
| `upload` | Smoke plus a generated JPEG through the real file input. Checks a decoded thumbnail before and after reload. |
| `batch` | Both languages of the first public product and order page, with the browser cache cleared and then reused. Upload six different generated JPEGs and require six distinct thumbnails after reload. |
| `order` | Upload plus one paid request using the preview key. Checks the count, matte finish, 10 × 15 cm size and price on screen. Requires that product in the test catalog. Accepts the quote in the synthetic cart and stops at Delivery before entering any contact details. |
| `roles` | Signed-out redirect, synthetic customer and admin profiles, denial and admission to product administration. |

## From a connected agent

Use a reviewed copy of this directory and its imports from main. Do not execute code from a fork or a PR in a privileged context. No npm install is needed for the Cloudflare path. Get the account ID from Cloudflare's account listing and the exact branch and commit from GitHub. From the repository root, run the following for one suite at a time.

```sh
export CLOUDFLARE_ACCOUNT_ID="<Pixea account ID>"
node browser/cli.mjs connector upload "$branch" "$sha"
```

Use `main` as the branch to test the persistent `dev` preview. The runner checks the immutable preview deployment and its test bindings before writing fixtures.

Pass the complete output unchanged as `code` to Cloudflare's execute tool. Use `truncate: false` for images. The code contains no credentials. Check that the response has `ok: true`, review the steps and warnings, and report the deployment URL and tag. If the deployment is stale, wait for the build and retry. Never substitute a production URL. Set `PIXEA_SCREENSHOT=1` for a base64 JPEG of product selection in smoke an order summary in order or a failure image in upload. The roles suite never captures account pages.

An operator with the same account access can run `node browser/cli.mjs remote upload "$branch" "$sha"` with a scoped `CLOUDFLARE_API_TOKEN` in the environment. The remote runner needs Workers read, Access app/policy and service token management, Browser Run, preview D1 write and, for upload and order, preview R2 list/delete. Keep this authority outside Workers Builds and pull request workflows. The agent connection used for verification already provides it.

## Isolation and cleanup

Run serially, outside manual Access reconciliation. Existing checks intentionally reject unexpected policies. The runner temporarily adds a Service Auth policy for exactly one 10-minute token to **Pixea branch previews**. It leaves the human allowlist and storefront alone. Browser Run receives the temporary credential inside Cloudflare. Chromium attaches it one request at a time, only to the verified deployment origin, and blocks other origins. The account API token is never passed to the browser. Avoid remote network traces containing credentials.

Guest checks use a random cart ID. Upload cleanup accepts only the hashed namespace of that cart in the private preview bucket. Role checks use random `example.invalid` identities with five-minute Auth.js database sessions. They exercise session handling and authorization. They skip email delivery and code entry. No real orders or messages are sent. The existing Worker suite covers the verification flow with simulated email.

The runner removes its policy, token, test users and sessions or guest cart and photos in a finally block. On interruption, inspect the preview application and service token inventory for the matching `Pixea browser <UUID>` pair. Confirm the run has stopped before removing only that pair. Review leftover fixtures individually. Never clear shared tables or buckets. Browser Run and preview resources count toward account usage.

## Local development

Start the local Worker on localhost port 8787 with the [sample product](../CLOUD_AGENT_STARTER_SKILL.md). Run from the repository root in another terminal.

```sh
npm ci --prefix browser
browser/node_modules/.bin/playwright install chromium
node browser/cli.mjs local upload
```

Use `CHROMIUM_PATH` for an existing Chromium executable. Local smoke and upload use disposable local data and leave a failure screenshot and Playwright trace in `.wrangler/browser/`. Keep them private. Run `node --test tests/browser.test.mjs` to validate the infrastructure guards with no account access.

## Rehearse locally

Use Node 24, run `npm ci` at the root and `npm ci --prefix browser`, then install Chromium with `npx --prefix browser playwright install chromium` or set `CHROMIUM_PATH` to an installed executable. Run `npm run cf:check`, `npm run test:cloudflare` and `npm run test:journey` in that order. The browser cases run serially against fresh local shops. Keep this shell free of production secrets. The pull request checkout job runs `npm run test:checkout` with disposable storage in English and Slovak. It checks checkout, lost responses, staff delivery and corrections. Use `node --test browser/journey.mjs` for the short guest upload check.

Run `npm run check:shop` against local D1 and local runtime settings. The command reports missing fields by name. It expects both payment methods for the first-order rehearsal. A pass cannot establish sender verification, legal approval, complete material coverage, remote access controls or readiness to launch. See [release checks](../docs/release-checks.md).

For the first-order handoff alone, run `node --test --test-concurrency=1 browser/checkout.mjs browser/identity.mjs` after the build. The English guest orders with a transfer and the Slovak customer pays on collection. Each run takes two photos from five to seven prints, interrupts submission, verifies the private receipt, opens the staff ZIP and compares its two originals and manifest to the upload. It records the exact payment, sends a question, delivers the order and verifies one feedback invitation and response. The identity cases exercise a separate browser, simultaneous cart transfers, reused links and customer isolation. All deliveries and payments are synthetic.


Run `node --test browser/batch.mjs` to rehearse the six-photo check with and without the order prompt. The prompt shows a count of six and four previews. The check opens manual settings to verify all six thumbnails individually, then verifies them again after reload. It never submits text for interpretation. For one authorized remote sample use the same connector command with `batch` instead of `upload`. Run serially. Each run uses a new guest cart and the same bounded cleanup as the upload check. The result gives page times to visible main content, the final upload acknowledgement, all thumbnails ready, reload time, request count and Access propagation retries. A cold browser cache says nothing about whether the Worker was already running. Readiness is recorded before the runner waits for outstanding writes and photo requests to finish. The wait before reloading is reported separately as `settleMs`. Browser cancellations after a successful action response have a separate count. Storage failures, extra upload requests, failed navigation and HTTP errors fail the check. The test stops before placing an order.

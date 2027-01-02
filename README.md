# Pixea

Pixea is pronounced **PIK-seh-ah**. The ending *-ea* sounds like the last two vowels in the Slovak word *orchidea*.

Pixea is a photo printing storefront with English and Slovak routes. Next.js 16 runs on Cloudflare Workers through OpenNext. A fresh installation starts with an empty database and a private photo bucket. Production and branch previews run under one Cloudflare Worker, `pixea-production`. They use separate databases, photo buckets and credentials. See [production setup and rollback](infra/README.md).

## Run locally

Use Node.js 24 and npm. The pinned Wrangler requires Node.js 22.19 or newer. Install development dependencies as well as runtime dependencies. The local app and tests can run without a Cloudflare login.

From the repository root, create a local secret on the first run. The file creation command fails safely if `.env.local` already exists.

```sh
npm ci
node -e 'const fs = require("node:fs"); const secret = require("node:crypto").randomBytes(32).toString("hex"); fs.writeFileSync(".env.local", fs.readFileSync(".env.template", "utf8").replace("AUTH_SECRET=", "AUTH_SECRET=" + secret), {flag: "wx", mode: 0o600})'
npm run db:migrate
npm run dev
```

Open [localhost:3000](http://localhost:3000). The root redirects to `/en` or `/sk`. Visit `/en/order` or `/sk/objednavka` to initialize a guest cart. Product pages need an active product. The [local testing guide](CLOUD_AGENT_STARTER_SKILL.md) includes a sample you can insert into local D1.

For the real Workers runtime on your machine, stop the development server and run `npm run cf:preview`. It builds the app and runs Wrangler locally at [localhost:8787](http://localhost:8787). Use `npm start` to restart the last Worker build. Next.js development and Wrangler use the same local D1 and R2 state under `.wrangler/state`. Use `localhost` consistently so cookies and localized rewrites stay on the same host.

### Design preview

Open `/en/design` or `/sk/design` for the component library and a clickable order flow. The preview has its own header, and anything inside a dotted "Mockup" border shows the future shop. It uses example products and prices, keeps chosen photos in the browser tab and sends nothing to the server. Production returns 404 for it.

The look is defined once, in `src/components/shop`. `shop.css` holds the colours, sizes and controls for every page. The home page, product page, print editor, order lines, order summary and checkout form are single components that both the shop and the preview render, so change them there. `tests/design.test.mjs` fails when a page stops using them or brings its own colours. The checkout form is shared too: the preview passes it example delivery prices and never places an order.

### Configuration

| Setting | Purpose |
| --- | --- |
| `AUTH_SECRET` | Required for Auth.js. Generate independent values for local development, remote previews and production. |
| `PIXEA_MFA_SECRET` | Stable, environment-specific runtime secret for [two-step verification](docs/account-mfa.md). Set before first enrollment. |
| `AUTH_TRUST_HOST` | Set to `true` for local development and managed preview hostnames. |
| `PIXEA_GOOGLE_CLIENT_ID` | Public web client ID from `infra/cloudflare.json` for `https://pixea.sk` only. Google Identity Services uses a popup with no redirect URI or client secret. Use a separate Google project for local testing. |
| `AUTH_RESEND_KEY` | Production runtime secret for email verification. Use a mail sink locally. |
| `OPENAI_API_KEY` | Optional runtime key for sentence-based ordering. Set independent keys on production and protected previews. |
| `OPENAI_ORDER_MODEL` | Optional override for the [order model](docs/ux/review/02/instructions/README.md). Defaults to `gpt-6-luna`. |
| `PIXEA_PREVIEW_RESEND_KEY` | Separate runtime secret for live sign-in codes on trusted remote previews. Never pass either key to a build. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Optional. Enables product drafting for administrators. |
| `GOOGLE_GENERATIVE_AI_MODEL` | Optional model override. |
| `PIXEA_PREVIEW_D1_ID` | Build variable for trusted branch previews. Use the pinned test database UUID. |
| `PIXEA_PRODUCTION_D1_ID` | Production build variable for the pinned production database. |

Next.js reads `.env.local`. Wrangler loads local environment files when `.dev.vars` is absent. If you prefer `.dev.vars`, put the same local runtime values there for Wrangler and keep `.env.local` for Next.js. Keep both files out of Git. The tests generate temporary credentials and capture email in memory.

### Checkout

Checkout requires `0001_accepted_orders.sql`. It adds nullable order fields, a revision counter, the mail queue and private feedback. Old Workers can continue to use existing orders. Keep the migration in place if rolling back the Worker.

Apply `0023_slovak_delivery.sql` and `0024_packeta_check.sql` before updating the Worker. Under **Shop details → Delivery in Slovakia** (`/sk/udaje-obchodu`), enter each pickup address on a separate line. Local pickup starts with “Po dohode” and is always free. Packeta starts at €3.69 and manual DPD home delivery at €4.92. Cash on delivery adds €2 to either carrier. Changing prices requires customers with open checkouts to review the new total.

Set production Worker secrets `PACKETA_API_KEY` (Slovak point feeds) and `PACKETA_API_PASSWORD` (XML API). The sender defaults to `pixea`. Set `PACKETA_SENDER` only to override it. Only production submits packets. The existing minute schedule picks up settled transfers and unpaid COD orders once staff move them to processed or prepared. Packeta receives the order reference, recipient, contact details, point ID, declared value, COD and provisional weight (`PACKETA_WEIGHT_KG`, default 1 kg). Verify weight, size, COD and point before handover. Adjust or cancel any already registered packet in Packeta if the order changes. No collection, label printing or carrier handover is requested by Pixea.

If credentials or feeds are unavailable, customers can still choose local pickup or DPD. The order page shows the Packeta barcode or a review warning. For uncertain submissions, first search Packeta by order reference and finish there manually. A unique database claim prevents duplicate submissions even after a timeout. Test fixtures can use `PIXEA_SHIPPING` with `PIXEA_DELIVERY_FIXTURE=1` for pre-migration scenarios. Never put production keys into a preview or a test fixture.

For transfers set `PIXEA_IBAN` and `PIXEA_BENEFICIARY` together. Confirm the account and scan a test code with the shop before accepting orders. Use only approved rates and destinations. The fixture never contacts a carrier or bank.

Set `PIXEA_MAIL_ORIGIN` to the canonical HTTPS origin without a trailing slash and `PIXEA_STAFF_EMAIL` to the shop inbox. Order links expire after 24 hours unless `PIXEA_LINK_HOURS` is set. For optional [private order replies](docs/ux/review/05/README.md#optional-email-replies), configure receiving separately. Branch previews leave order mail queued. Test delivery and retries in the local mailbox with `node --test browser/checkout.mjs` after the [browser setup](browser/README.md).

### Storage and uploads

| Binding | Use |
| --- | --- |
| `DB` | D1 SQLite through Drizzle. Stores products, carts, orders and Auth.js records. |
| `PHOTOS` | Private R2 bucket for originals and JPEG thumbnails. |
| `IMAGES` | Cloudflare Images for thumbnail generation and Next.js image optimization. |
| `ASSETS` | Static files from `.open-next/assets`. |

Uppy uploads to the Worker on the same origin. The `/api/s3` routes validate the current cart and use the native R2 binding. Guests can upload up to 32 MiB per file. Signed-in uploads above 48 MiB use 8 MiB parts, up to 10 GiB. Thumbnail generation is best effort. The guest threshold is 12 MiB and the [Images binding](https://developers.cloudflare.com/images/optimization/binding/) accepts inputs up to 20 MB. Unsupported files retain their originals. Preview metadata contains format and dimensions.

## MCP servers

[Connect a dev MCP client or run the local demos](mcp/README.md) for Pixea Customer, Pixea Studio and Pixea Admin. Production connections require private access.

## Verify a change

```sh
npm run lint
npm run cf:check
npm run test:cloudflare
```

`cf:check` runs the Next.js and OpenNext builds and a Wrangler dry run. It writes the bundle under `.open-next/test-bundle` without publishing. Rebuild before testing code changes. The tests exercise that bundle in Miniflare using temporary D1, R2, Images and a simulated email service. They also check the preview configuration. No live account is required.

For schema changes, edit `src/db/schema.ts`, run `npm run db:generate`, review the new SQL and metadata in `drizzle/d1/`, then run `npm run db:migrate` locally. Only the files in `drizzle/d1/` apply to D1. Earlier migrations are retained as history. Trusted main deployments apply [reviewed, backward-compatible production migrations](infra/README.md#production-migrations) before publishing the Worker.

## Dependency maintenance

Keep GitHub vulnerability alerts enabled. Automatic Dependabot pull requests are disabled for this repository. For a refresh, run `npm outdated` and `npm audit` on Node 24. Review the affected packages and update the manifest and lockfile together in one branch. Check the transitive overrides with `npm ls terser dompurify domutils esbuild` and remove each pin when the parent accepts a patched version.

Run `npm ci`, `npm audit`, `npm run infra:check`, `npm run lint`, `npm run cf:check` and `npm run test:cloudflare`. Review install scripts and the lockfile before pushing a trusted branch. Check the protected preview and the subsequent main deployment.

## Remote branch previews

The Preview link workflow adds the branch URL to same-repository pull requests on open, reopen, edits, new commits and marking ready for review. The URL stays the same across pushes. Check Workers Builds for deployment status before testing. Forks and excluded branches receive no link.

Only publish reviewed branches. Use test data and [configure preview secrets](infra/README.md#runtime-secrets-and-delivery) on the **Previews Base** tab of `pixea-production`. New previews inherit the preview authentication secret and a separate Resend key. Sign-in emails have a `[Preview]` subject prefix. Missing preview credentials never fall back to production mail.

The [persistent preview](https://dev.pixea.sk) runs the last successful preview build of `main` on test storage. Sign in through Cloudflare Access. Product edits and uploads persist across deploys and are shared with feature previews. Contact forms never email the shop.

Workers Builds has a separate preview trigger for pushes to `pixea/web`. It checks the commit against the upstream branch before dependency installation and again before deployment. An external fork opening a PR cannot satisfy this check with its own code. Treat pushing a branch to this repository as authorizing its code to use preview resources. Keep fork contributions on the fork until reviewed. The separate production connection requires protected `main`. See [the build setup](infra/README.md#trusted-branch-pushes).

For a manual preview, use an operator shell. The root Wrangler file is for local work. Its build guard rejects a bare deploy with local storage bindings. Protect preview hostnames and deployment URLs with Cloudflare Access before publishing a mail-enabled preview. For a trusted feature branch, set `PIXEA_PREVIEW_D1_ID` to the verified test UUID, `PIXEA_PREVIEW_EMAILS` to the approved comma-separated tester addresses, and `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` for [preview deployment and Access verification](infra/README.md#prepare-a-trusted-preview). The branch command checks live Access, routing and inherited bindings before uploading. Run `npm run cf:check`, `npm run test:cloudflare` and then `npm run cf:branch`. The last command publishes a remote Preview. `npm run cf:preview` is entirely local.

### Shared preview database

Previews have separate code and URLs. **They share D1 tables and R2 objects.** Use synthetic records and test photos. Rehearse breaking changes on disposable local storage. Coordinate the shared migration journal before publishing a schema change.

Create an ignored `.wrangler-preview-migrations.json` beside `wrangler.jsonc`. Replace the placeholder with the same verified UUID used for `PIXEA_PREVIEW_D1_ID`.

```json
{
  "d1_databases": [
    {
      "binding": "PREVIEW_DB",
      "database_name": "pixea-preview",
      "database_id": "<preview-database-uuid>",
      "migrations_dir": "drizzle/d1"
    }
  ]
}
```

After verifying the target account and database, apply each migration once per shared database from a trusted checkout. This command writes to the remote preview database and runs separately from branch builds.

```sh
npx wrangler d1 migrations apply PREVIEW_DB --remote --config .wrangler-preview-migrations.json
```

See Cloudflare's [Worker Previews](https://developers.cloudflare.com/workers/previews/), [build branches](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) and [resource isolation](https://developers.cloudflare.com/workers/previews/resources/) guides.

## Idle behavior and costs

The Worker handles requests on demand. No application server, database process or scheduled task has to stay running. D1 records and R2 photos persist when requests stop. Storage, operations, image transformations, builds, paid plan minimums and optional external services can still incur charges. Removing a branch preview leaves the shared data in place. Review usage and retention for test uploads.

Pixea is licensed under [AGPL-3.0-only](LICENSE).

### Packeta connection check

In production D1, run `INSERT INTO packetaCheck(id,state) VALUES(1,'requested') ON CONFLICT(id) DO UPDATE SET state='requested'`. After the next minute job, query `SELECT * FROM packetaCheck`. Expect positive branch and box counts and state `valid`. The check calls `packetAttributesValid` with synthetic details. No parcel is created.

# Pixea

Pixea is a photo printing storefront with English and Slovak routes. Next.js 16 runs on Cloudflare Workers through OpenNext. A fresh installation starts with an empty database and a private photo bucket. This project has no data import or production rollout step.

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

See [ordering and fulfillment](docs/orders.md) for product setup, fees, payment instructions, confirmation emails, partner galleries and pricing rules. Use `npm run db:sample` for a disposable local shop and the [browser test guide](CLOUD_AGENT_STARTER_SKILL.md#browser-journeys) for a complete rehearsal.

### Configuration

| Setting | Purpose |
| --- | --- |
| `AUTH_SECRET` | Required for Auth.js. Generate independent values for local development and remote previews. |
| `AUTH_TRUST_HOST` | Set to `true` for local development and managed preview hostnames. |
| `AUTH_RESEND_KEY` | Optional. Enables email verification through Resend. Configuring a live key can send real email. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Optional. Enables product drafting for administrators. |
| `GOOGLE_GENERATIVE_AI_MODEL` | Optional model override. |
| `PIXEA_PREVIEW_D1_ID` | Build variable for remote branch previews only. Use the UUID of the dedicated preview database. |

Next.js development reads `.env.local`. For local Worker testing, use an ignored `.dev.vars` file for Wrangler runtime credentials and move `.env.local` outside the project before building. OpenNext can embed local environment values in the generated Worker. Never bundle production secrets. The Worker tests use temporary credentials and a local email sink.

### Storage and uploads

| Binding | Use |
| --- | --- |
| `DB` | D1 SQLite through Drizzle. Stores products, carts, orders and Auth.js records. |
| `PHOTOS` | Private R2 bucket for originals and JPEG thumbnails. |
| `IMAGES` | Cloudflare Images for thumbnail generation and Next.js image optimization. |
| `ASSETS` | Static files from `.open-next/assets`. |

Uppy uploads to the Worker on the same origin. The `/api/s3` routes validate the current cart and use the native R2 binding. Guests can upload up to 32 MiB per file. Signed-in uploads above 48 MiB use 8 MiB parts, up to 10 GiB. Thumbnail generation is best effort. The guest threshold is 12 MiB and the [Images binding](https://developers.cloudflare.com/images/optimization/binding/) accepts inputs up to 20 MB. Unsupported files retain their originals. Preview metadata contains format and dimensions.

## Verify a change

```sh
npm run lint
npm test
npm run cf:check
npm run test:cloudflare
```

`cf:check` runs the Next.js and OpenNext builds and a Wrangler dry run. It writes the bundle under `.open-next/test-bundle` without publishing. Rebuild before testing code changes. The tests exercise that bundle in Miniflare using temporary D1, R2, Images and a simulated email service. They also check the preview configuration. No live account is required.

For schema changes, edit `src/db/schema.ts`, run `npm run db:generate`, review the new SQL and metadata in `drizzle/d1/`, then run `npm run db:migrate` locally. Only the files in `drizzle/d1/` apply to D1. Earlier migrations are retained as history.

## Remote branch previews

**Remote setup is optional.** The following steps create or modify Cloudflare resources. Use a dedicated test account or resources with no production routes, data or credentials. Preview URLs are public by default. Protect private previews with Cloudflare Access.

1. Prepare the `pixea-preview` Worker project, an empty D1 database named `pixea-preview`, a private R2 bucket named `pixea-photos-preview` and access to Images. The first Worker Preview can be created without deploying to production.
2. Apply the shared D1 schema once as described below. Keep later migrations compatible with other branches sharing the same database.
3. Set a preview-only `AUTH_SECRET` in **Previews Base** before creating previews. The interactive command is `npx wrangler preview base-config secret put AUTH_SECRET`. Base changes apply to new previews. Update existing previews individually if rotating a value. Use test-only integration keys where needed.
4. Configure Workers Builds for the repository root. Set the build environment variable `PIXEA_PREVIEW_D1_ID` to the verified UUID from step 1. Use Node.js 24. Keep secrets in the preview runtime, outside the build environment.
5. Under **Settings → Build → Branch control**, keep `main` designated as the production branch. For this preview-only project, use a harmless production Deploy command such as `node -e "console.log('Preview project only')"`. Confirm that no automatic production deploy command is enabled before connecting the repository.

| Workers Builds setting | Value |
| --- | --- |
| Build command | `npm run cf:check && npm run test:cloudflare` |
| Preview command | `npm run cf:branch` |
| Enable Preview Builds | Enable only for a trusted repository whose non-production branches may use preview resources. |

The branch control switch applies to **all** non-production pushes. Leave it off and run the preview command manually on an approved branch if narrower access is needed. A manual run requires Cloudflare authentication, an exported `PIXEA_PREVIEW_D1_ID`, and a fresh `npm run cf:build`.

`scripts/preview.mjs` reads `WORKERS_CI_BRANCH` or the current Git branch. It derives a stable preview name with a short hash, generates a temporary Wrangler configuration, and runs `wrangler preview`. Rebuilding a branch updates its URL. `npm run cf:branch` publishes a remote Preview. `npm run cf:preview` is entirely local.

### Shared preview database

Previews have separate code and URLs. **They share D1 tables and R2 objects.** Use synthetic records and test photos. For a breaking schema change, select an isolated preview database and ensure the migration configuration points to the same ID as the branch preview.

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

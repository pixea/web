# Pixea infrastructure

| Target | Worker and D1 | Private R2 | Delivery |
| --- | --- | --- | --- |
| Shared test | `pixea-preview` | `pixea-photos-preview` | Trusted branches via `npm run cf:branch` |
| Production | `pixea-production` | `pixea-photos-production` (EU) | Reviewed `main` via `npm run cf:production` |

Both databases have EU jurisdiction. The existing preview bucket uses the default jurisdiction. All previews share test storage. No deployment copies data. The production Worker initially serves a private maintenance response with no public domain, workers.dev endpoint or version URLs. Connecting the public domain is a separate release step.

## Ownership and drift

[cloudflare.json](cloudflare.json) declares resources. [builds.json](builds.json) declares GitHub build settings. Wrangler builds runtime bindings from these targets and the repository's build defaults. Database UUIDs are checked against SHA-256 fingerprints of their lowercase, canonical form. A planned database replacement needs a reviewed fingerprint change. No API credentials, secret values or customer records belong in the repository.

1. Use Node 24 and `npm ci`. Run `npm run infra:check` offline. Run `npm run cf:check` before `npm run test:cloudflare`. A local operator can set both non-secret D1 UUIDs to run `npm run cf:check:targets`. It validates each configuration with Wrangler deploy dry-run. Wrangler preview has no dry-run, so the preview check uses its effective bindings. The scripts remove temporary configurations.
2. For the live inventory set `CLOUDFLARE_ACCOUNT_ID` and an account-scoped `CLOUDFLARE_API_TOKEN` in the operator shell. Use read access for Workers, D1, R2 and Workers Builds where available. `npm run infra:plan` reads resources, adopts exact names, checks bucket privacy and reports pending operations. Exit 2 means changes or prerequisites remain. Incomplete inventories and unexpected resources fail closed.
3. For initial setup only, review the plan then use `npm run infra:plan -- --create-production` with create access for Workers, D1 and R2. This only adds absent production resources. It never writes shared test data, replaces storage, connects routes or authorizes GitHub. Repeat the inventory after creation. Before first deploy, initialize the Worker privately and use an independent random `AUTH_SECRET`. Do not rotate an existing value during setup.
4. Apply migrations separately from builds. For an empty production database verify its name, UUID and EU jurisdiction against the inventory, then use `npx wrangler d1 migrations apply pixea-production --remote --config .wrangler-target-migrations.json` with an ignored, single-database config matching the example below. Run the same command with `migrations list` before and after applying. Stop on any unknown journal entry. Production starts at `0000_initial.sql`. The test database has additional preview history from #44. Reconcile it in #78 before another migration. Never seed production.

```json
{
  "d1_databases": [{
    "binding": "DB",
    "database_name": "pixea-production",
    "database_id": "<verified production UUID>",
    "migrations_dir": "drizzle/d1"
  }]
}
```

## Runtime secrets and delivery

Under Workers & Pages → the selected Worker → Settings → Runtime variables and secrets, select the tab below. Add each value as a **Secret**. Generate independent random authentication secrets and use two distinct sending-only Resend keys scoped to the shop domain. Keep them out of build variables and Git.

| Worker | Tab | Runtime secrets |
| --- | --- | --- |
| `pixea-production` | Production | `AUTH_SECRET`, `AUTH_RESEND_KEY` |
| `pixea-preview` | Previews Base | `AUTH_SECRET`, `PIXEA_PREVIEW_RESEND_KEY` |

Previews Base is a template for new previews under that Worker. The generated `previews` configuration supplies test bindings. [Base secret updates](https://developers.cloudflare.com/workers/previews/configuration/) leave existing previews unchanged. For a reviewed existing preview, deploy the updated code and use `npx wrangler preview secret put PIXEA_PREVIEW_RESEND_KEY --worker-name pixea-preview --name <preview>`. Enter the key at the prompt. Verify its independent authentication secret too.

Only reviewed code may receive the mail key. Workers Builds has a separate **Enable Preview Builds** switch even when the main trigger does nothing. Keep it off on both projects. The plan checks this switch for connected Workers and reports missing preview secrets independently of the production prerequisites. Verify [Cloudflare Access for preview deployments](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) before using live mail. Use approved test inboxes, synthetic shop data and no live payment keys. Local tests intercept all mail.

- Use the existing GitHub connection for `pixea/web`. Before enabling the main trigger, merge the reviewed infrastructure scripts, check branch protection and register a dedicated production Workers Builds token with only the deployment permissions needed in this account. Keep infrastructure writes, migration access, billing and DNS outside routine deploys. Pass the registered build token UUID as `PIXEA_PRODUCTION_BUILD_TOKEN_UUID` to the operator script. The secret token itself stays at Cloudflare. Do not share that token with previews.
- With Workers Builds edit access, inspect `npm run infra:plan`, then use `npm run infra:plan -- --configure-builds` for the reviewed changes. It skips production until both runtime secrets exist and requires a distinct registered token to create the trigger. It sets Node 24 and the corresponding database UUID for each project. Repeat the plan. Check the first trusted main build, deployed revision and runtime bindings before adding routes. Keep a single source for the public route when enabling it, as Wrangler deploys can reconcile routes.
- Before enabling public traffic, run #56. Check both locales for noindex, verify test Access coverage, inspect direct object access, and test sign-in and a private upload on each configured surface. Noindex is not access control. Use synthetic data for previews. To give the first administrator access, wait for the intended owner to verify the exact email in the appropriate environment. Confirm the verified user ID and update only that record via authorized D1 administration. Verify the role after sign-in and that another account stays a customer. Never automatically grant the first visitor administrative rights.

## Recovery

Pause the production trigger before rollback. In the production Worker deployment history select the last verified version compatible with the database, or return to maintenance. Check bindings and route state again. Preserve accepted orders and originals. Do not reset D1, remove buckets or copy preview data to undo a code deployment. Correct incompatible schema changes with a reviewed forward migration. Revoke temporary provisioning access when setup is complete.

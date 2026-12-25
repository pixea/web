# Pixea infrastructure

One Worker, `pixea-production`, owns production and all new [branch Previews](https://developers.cloudflare.com/workers/previews/). Both deployment scripts select this Worker and generate explicit bindings. Production uses the top level and branches use Wrangler’s `previews` block.

| Target | D1 | Private R2 | Delivery |
| --- | --- | --- | --- |
| Shared test | `pixea-preview` | `pixea-photos-preview` | Trusted branches via `npm run cf:branch` |
| Production | `pixea-production` | `pixea-photos-production` (EU) | Reviewed `main` via `npm run cf:production` |

Both databases have EU jurisdiction. The existing preview bucket uses the default jurisdiction. All previews share test storage. No deployment copies data. The production Worker initially serves a private maintenance response with no public domain, workers.dev endpoint or version URLs. Connecting the public domain is a separate release step.

## Ownership and drift

[cloudflare.json](cloudflare.json) declares resources. [builds.json](builds.json) declares GitHub build settings. Wrangler builds runtime bindings from these targets and the repository's build defaults. Database UUIDs are checked against SHA-256 fingerprints of their lowercase, canonical form. A planned database replacement needs a reviewed fingerprint change. No API credentials, secret values or customer records belong in the repository.

1. Use Node 24 and `npm ci`. Run `npm run infra:check` offline. Run `npm run cf:check` before `npm run test:cloudflare`. A local operator can set both non-secret D1 UUIDs to run `npm run cf:check:targets`. It validates each configuration with Wrangler deploy dry-run. Wrangler preview has no dry-run, so the preview check uses its effective bindings. The scripts remove temporary configurations.
2. For the live inventory set `CLOUDFLARE_ACCOUNT_ID` and a user-owned `CLOUDFLARE_API_TOKEN` scoped to the Cloudflare account in the operator shell. Use read access for Workers, D1, R2 and Workers Builds where available. `npm run infra:plan` reads resources, adopts exact names, checks bucket privacy and reports pending operations. Exit 2 means changes or prerequisites remain. Incomplete inventories and unexpected resources fail closed.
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

Under Workers & Pages → pixea-production → Settings → Runtime variables and secrets, select the tab below. Add each value as a **Secret**. Generate independent random authentication secrets and use two distinct sending-only Resend keys scoped to the shop domain. Keep them out of build variables and Git.

| Worker | Tab | Runtime secrets |
| --- | --- | --- |
| `pixea-production` | Production | `AUTH_SECRET`, `AUTH_RESEND_KEY` |
| `pixea-production` | Previews Base | `AUTH_SECRET`, `PIXEA_PREVIEW_RESEND_KEY` |

Previews Base is a template for new previews under that Worker. The generated `previews` configuration supplies test bindings. [Base secret updates](https://developers.cloudflare.com/workers/previews/configuration/) leave existing previews unchanged. For a reviewed existing preview, deploy the updated code and use `npx wrangler preview secret put PIXEA_PREVIEW_RESEND_KEY --worker-name pixea-production --name <preview>`. Enter the key at the prompt. Verify its independent authentication secret too.

### Prepare a trusted preview

1. Run `npm run infra:plan` and review missing bindings. Then run `npm run infra:plan -- --configure-preview-base` with Workers write access. It fills absent preview bindings and generates a new authentication secret only when missing. A conflicting binding stops the operation. Enter the separate Resend key through the dashboard. The plan reports any outstanding prerequisites even after a successful partial setup.
2. Keep **Enable Preview Builds** off. Every new Preview can receive these secrets. Review the code and dependencies before deployment. Tests use synthetic records and an in-memory email sink.
3. Before enabling any preview URL, complete [Zero Trust setup](https://developers.cloudflare.com/cloudflare-one/setup/). Protect **Previews only** on the shared Worker with [Cloudflare Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/). Allow only the approved team. Keep production independent. The initial configuration intentionally keeps both `workers_dev` and `preview_urls` off. Enable preview routing in a separate reviewed change after the policy is verified. Test branch, deployment and version URLs signed out and as an approved team member. Version URLs can use production resources, so only use branch Previews for testing.
4. Use [the branch instructions](../README.md#remote-branch-previews) and verify the preview binding names and database identity before testing email with an approved inbox. Never use live payment data.

### Connect main

- After merging the configuration and protecting `main`, use the existing GitHub authorization for `pixea/web`. Register a dedicated production deploy credential under **Settings → Builds → API token**. Keep infrastructure writes, migrations, billing and DNS outside routine deploys.
- Supply `PIXEA_PRODUCTION_BUILD_TOKEN_UUID` and `PIXEA_PREVIEW_BUILD_TOKEN_UUID` to the operator script for initial connection. Use distinct registered UUIDs from [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/). The existing preview token can supply the second UUID. Cloudflare holds the credential values. The disabled preview build template stops before deployment.
- Review `npm run infra:plan`, then use `npm run infra:plan -- --configure-builds`. The initial connection includes Node 24, the production D1 UUID, main commands and disabled automatic previews. Repeat the plan and inspect the first build and runtime bindings before adding routes.
- Before enabling public traffic, run #56. Check both locales for noindex, verify test Access coverage, inspect direct object access, and test sign-in and a private upload on each configured surface. Noindex is not access control. Use synthetic data for previews. To give the first administrator access, wait for the intended owner to verify the exact email in the appropriate environment. Confirm the verified user ID and update only that record via authorized D1 administration. Verify the role after sign-in and that another account stays a customer. Never automatically grant the first visitor administrative rights.

### Transition from the old Worker

The old Worker named `pixea-preview` has automatic previews off and excludes `*` from its main trigger. Its deploy command is a no-op even if a build bypasses path filters. It can keep serving earlier demos during verification. The planner no longer depends on this Worker. After the new protected preview passes the release checks, retire old URLs and the old Worker separately. Keep the **database** named `pixea-preview` and the **bucket** named `pixea-photos-preview`. The shared Worker uses both.

## Recovery

Pause the production trigger before rollback. In the production Worker deployment history select the last verified version compatible with the database, or return to maintenance. Check bindings and route state again. Preserve accepted orders and originals. Do not reset D1, remove buckets or copy preview data to undo a code deployment. Correct incompatible schema changes with a reviewed forward migration. Revoke temporary provisioning access when setup is complete.

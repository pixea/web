# Pixea infrastructure

One Worker, `pixea-production`, owns production and all new [branch Previews](https://developers.cloudflare.com/workers/previews/). Both deployment scripts select this Worker and generate explicit bindings. Production uses the top level and branches use Wrangler’s `previews` block.

| Target | D1 | Private R2 | Delivery |
| --- | --- | --- | --- |
| Shared test | `pixea-preview` | `pixea-photos-preview` | Verified upstream pushes or manual `npm run cf:branch` |
| Production | `pixea-production` | `pixea-photos-production` (EU) | Reviewed `main` via `npm run cf:production` |

Both databases have EU jurisdiction. The existing preview bucket uses the default jurisdiction. All previews share test storage. No deployment copies data. The production Worker serves the current release privately on `pixea.sk`. The apex has a dedicated Access application. Its workers.dev production hostname stays disabled. The preview switch also enables Worker version URLs behind Access. Public ordering is a separate release.

## Ownership and drift

[cloudflare.json](cloudflare.json) declares resources. [builds.json](builds.json) declares GitHub build settings. Wrangler builds runtime bindings from these targets and the repository's build defaults. Database UUIDs are checked against SHA-256 fingerprints of their lowercase, canonical form. A planned database replacement needs a reviewed fingerprint change. No API credentials, secret values or customer records belong in the repository.

1. Use Node 24 and `npm ci`. Run `npm run infra:check` offline. Run `npm run cf:check` before `npm run test:cloudflare`. A local operator can set both non-secret D1 UUIDs to run `npm run cf:check:targets`. It validates each configuration with Wrangler deploy dry-run. Wrangler preview has no dry-run, so the preview check uses its effective bindings. The scripts remove temporary configurations.
2. For the live inventory set `CLOUDFLARE_ACCOUNT_ID` and a user-owned `CLOUDFLARE_API_TOKEN` scoped to the Cloudflare account in the operator shell. Use read access for Workers, D1, R2 and Workers Builds where available. `npm run infra:plan` reads resources, adopts exact names, checks bucket privacy and reports pending operations. Exit 2 means changes or prerequisites remain. Incomplete inventories and unexpected resources fail closed.
3. For initial setup only, review the plan then use `npm run infra:plan -- --create-production` with create access for Workers, D1 and R2. This only adds absent production resources. It never writes shared test data, replaces storage, connects routes or authorizes GitHub. Repeat the inventory after creation. Before first deploy, initialize the Worker privately and use an independent random `AUTH_SECRET`. Do not rotate an existing value during setup.
4. Follow [production migrations](#production-migrations) for schema changes. Never seed production.

## Production migrations

After the trusted main build passes, `npm run cf:production` checks the pinned database ID, name and EU jurisdiction. It compares the ordered D1 journal and the actual tables and indexes with a local replay. If migrations are pending, it validates the whole batch and records a D1 Time Travel bookmark in the private build log before invoking Wrangler. Deployment waits for the final journal, schema, integrity and foreign-key checks. Dry runs and preview builds never migrate production.

For automatic rollout, review the SQL against both the previous and new Worker. Rehearse on disposable storage and coordinate the shared preview upgrade first. Add the exact filename and SHA-256 from `sha256sum drizzle/d1/<file>.sql` to [automatic-migrations.json](automatic-migrations.json) in the same PR. Only approve backward-compatible Drizzle table and index creation or column additions. Keep existing files immutable. The production build token needs D1 write access.

Coordinate destructive changes, data rewrites and initial database setup separately. Leave those files out of the automatic list. Verify the target and journal, capture a recovery bookmark and schedule the change before deploying code that depends on it. Use a single-database config such as `.wrangler-target-migrations.json` for the reviewed operator run. Check `npx wrangler d1 migrations list DB --remote --config .wrangler-target-migrations.json` before and after applying. Stop on unknown entries.

If a migration fails, Wrangler rolls back that file. Earlier successful migrations remain recorded. Check the journal before retrying. Keep compatible additions when rolling back the Worker. Restoring a bookmark can discard later writes and requires separate coordination.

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

For [ordering in a sentence](../docs/ux/review/02/instructions/README.md), add a separate `OPENAI_API_KEY` secret on each tab. Use a test project for Previews Base. The model override is optional. For an existing preview such as `dev`, enter the preview project key on that preview as well.

Previews Base is a template for new previews under that Worker. The generated `previews` configuration supplies test bindings. [Base secret updates](https://developers.cloudflare.com/workers/previews/configuration/) leave existing previews unchanged. For a reviewed existing preview, deploy the updated code and use `npx wrangler preview secret put PIXEA_PREVIEW_RESEND_KEY --worker-name pixea-production --name <preview>`. Enter the key at the prompt. Verify its independent authentication secret too.

### Prepare a trusted preview

1. Run `npm run infra:plan` and review missing bindings. Then run `npm run infra:plan -- --configure-preview-base` with Workers write access. It fills absent preview bindings and generates a new authentication secret only when missing. A conflicting binding stops the operation. Enter the separate Resend key through the dashboard. The plan reports any outstanding prerequisites even after a successful partial setup.
2. Keep the extra **Enable Preview Builds** switch off. The filtered trigger below already publishes branch Previews. Every new Preview can receive the shared test secrets. Tests use synthetic records and an in-memory email sink.
3. Complete [Zero Trust setup](https://developers.cloudflare.com/cloudflare-one/setup/). In the operator shell set `PIXEA_PREVIEW_EMAILS` to the approved comma-separated email addresses. Never commit this list. Include Workers, Access organization, identity provider and application/policy read permissions. Use the same read permissions plus preview deployment rights for `cf:branch`.
4. Run `npm run infra:plan`, then `npm run infra:plan -- --configure-access` with Access application and policy write permission. If no one-time PIN provider exists, initial setup also needs identity provider write permission. This adopts exact matching [preview-only Access policies](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) or provisions missing ones. The old Worker gets its own policy while it exists. Conflicting coverage, extra rules and changed email lists require review. The planner never overwrites an existing policy.
5. Check the plan again. Use `npm run infra:plan -- --enable-preview-urls` with Workers write permission to enable just the shared Worker’s previews. This verifies the live policy first and reads the route back. Production deploys preserve the current preview flag and leave the production workers.dev endpoint off. Keep the root Wrangler defaults off.
6. Follow the [branch instructions](../README.md#remote-branch-previews). Check branch and deployment URLs, a direct asset and version URLs signed out. Expect the appropriate Access login. Use only a **branch Preview** to test the shop with an approved inbox. [Version URLs](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) use production bindings. Check preview D1, private R2 and mail secret names before any test. Never use live payment data.

If a URL serves content signed out, immediately disable preview URLs on that Worker, leave production workers.dev off, and recheck anonymously. Resolve policy drift before running the enable step again. Disabling routing does not remove deployments or data.

### Trusted branch pushes

Workers Builds listens to branch pushes in `pixea/web`. The trusted preview trigger includes `*` and excludes the reserved ref `HEAD`. It runs `wrangler preview` through the repository script. Only verified builds of `main` can write the named `dev` preview. A branch named `dev` gets its own hashed name. The independent production trigger still runs only on `main`. The two builds can finish at different times. The trigger command is stored outside the checkout. It compares the checked-out SHA and the event SHA with the exact branch ref returned by `git ls-remote` from the canonical public GitHub repository. The command rejects pull refs, Dependabot and Renovate branches, stale pushes and missing upstream refs. `SKIP_DEPENDENCY_INSTALL=1` makes the trigger run this check before `npm ci`. It repeats the check before deployment.

A fork pull request is not a trusted push. Keep outside contributions on their forks through review. Anyone who can push code to this repository can run code with the preview deployment credential and preview bindings. Limit write access accordingly. Access protects HTTP requests. It does not sandbox deployed code. Never publish unreviewed code by copying it onto a repository branch.

For initial setup, verify the existing GitHub connection for repository ID `274494272` and set `PIXEA_REPO_CONNECTION_UUID` and `PIXEA_PREVIEW_BUILD_TOKEN_UUID` in the operator shell. Use the same Access and inventory checks as above. Plan with `npm run infra:plan`, then use `npm run infra:plan -- --configure-trusted` with Workers Builds write permission. The script can adopt the exact existing trigger and read its IDs on later runs. Review any conflicts before changing commands. CI receives the test database ID, Node version and install switch. It does not require the tester list or either mail key at build time.

The `pixea.sk` custom domain serves production at the apex and Worker Previews under `*.pixea.sk`. The named preview is [dev.pixea.sk](https://dev.pixea.sk). Check the Worker’s preview-only Access destination before enabling custom preview traffic. Verify signed-out redirects on both URL families after routing changes. Disable preview traffic on the custom domain as well as workers.dev in an emergency. Keep production enabled at the apex.

The first preview must be published manually. Keep at least one verified preview as a signed-out login check for subsequent deployments. Inspect the branch URL, immutable deployment and binding names after the first push. To pause branch deployments, exclude all paths on the trusted trigger and review the reported drift before restoring it.

### Protect main

[main.json](main.json) defines a GitHub branch ruleset for `refs/heads/main`. It requires a pull request and resolved review threads, prevents deletion and force pushes, and has no bypass actors. It permits solo merges with zero required approvals. Review that choice before applying. Existing branch protection or competing branch rulesets stop creation for manual reconciliation.

Use Node 24 and [GitHub CLI](https://cli.github.com/) on an operator machine. Run `node scripts/main.mjs` to plan and `node scripts/main.mjs --apply` to create and check the missing ruleset. An interactive terminal reuses your GitHub CLI session or starts browser login. Choose an account with administration access to `pixea/web`. No copy of a GitHub token is needed. Exit 2 means creation is pending. For unattended use, pre-authenticate GitHub CLI or supply a repository-scoped `GH_TOKEN` or `GITHUB_TOKEN`. Keep GitHub credentials out of Workers Builds. The production connection checks the live ruleset before creating or updating the main trigger.

### Private storefront

The operator owns the apex separately from the branch preview policy. Use the same approved team and Cloudflare operator environment as above. Include zone, DNS and route read permissions and Workers domain management permission for setup. Do not grant the routine build credential Access management permissions.

1. Run `node scripts/private-main.mjs --configure-access` to adopt or create the exact `pixea.sk` login policy. Verify it before routing. This command leaves DNS unchanged.
2. Run `node scripts/private-main.mjs` to check the current deployment against GitHub main, production bindings, private buckets, Access and route ownership. For an initial deployment to a disconnected domain, `PIXEA_RELEASE_VERSION` can select an already uploaded production version with a matching `workers/commit_sha`. Keep the prior version ID for recovery.
3. Review the plan before running `node scripts/private-main.mjs --apply`. It can promote the specified version before the first domain attachment. It refuses to overwrite a conflicting domain or change the version on an attached domain. It never writes individual DNS records. Unset the version override after setup. Run the plan again and check the root, both order pages and a static file signed out. Expect the private storefront Access login.
4. Keep the apex policy enabled until the launch review in #56. Removing the preview policy will not open the storefront. If the storefront login is missing, pause deployments and detach the custom domain while restoring the exact policy.

### Connect main

- After merging the configuration and protecting `main`, use the existing GitHub authorization for `pixea/web`. Use a separate user-owned production deploy credential under **Settings → Builds → API token**. Workers Builds needs a credential even when an operator already has access to deploy a snapshot. Use a different credential for trusted previews. If the dashboard only offers token creation while connecting Git, verify the production and preview commands and keep automatic preview builds disabled before saving. Keep provisioning, destructive schema changes, billing and DNS outside routine deploys.
- Supply `PIXEA_PRODUCTION_BUILD_TOKEN_UUID` to the operator script. The trusted trigger provides the existing preview token UUID. Use distinct registered UUIDs from [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/). Cloudflare holds the credential values. The planner recognizes the dashboard main trigger by the Worker ID and checks the GitHub owner, repository ID, branch, filters and deployment credentials. The command checks the current upstream main SHA before installing dependencies and again before deployment. Do not enable a second preview mechanism.
- Review `npm run infra:plan`, then use `npm run infra:plan -- --configure-builds`. The initial connection includes Node 24, the production D1 UUID, main commands and disabled automatic previews. Reconnecting Git can remove the independent preview trigger. Recheck both triggers and rerun `--configure-trusted` if needed. During token setup, an inert main trigger with both commands set to `exit 1` and every path excluded allows preview setup. Select a dedicated production token before applying the main settings. Repeat the plan and inspect the first build and runtime bindings before adding routes.
- Before enabling public traffic, run #56. Check both locales for noindex, verify test Access coverage, inspect direct object access, and test sign-in and a private upload on each configured surface. Noindex is not access control. Use synthetic data for previews. To give the first administrator access, wait for the intended owner to verify the exact email in the appropriate environment. Confirm the verified user ID and update only that record via authorized D1 administration. Verify the role after sign-in and that another account stays a customer. Never automatically grant the first visitor administrative rights.

### Retired demo Worker

The `pixea-preview` Worker is offline. Both workers.dev switches are disabled, the Git trigger is disconnected and the legacy Access policy stays in place. The Bodka and shop demos were retired by request. PR #44 remains available as a code reference. The inventory check rejects a reactivated hostname, custom domain or build trigger. It also works if the old Worker is absent.

Keep the **database** named `pixea-preview` and the **bucket** named `pixea-photos-preview`. Both are active resources for the shared Worker's previews.

## Recovery

Pause the production trigger before rollback. In the production Worker deployment history select the last verified version compatible with the database, or return to maintenance. Check bindings and route state again. Preserve accepted orders and originals. Do not reset D1, remove buckets or copy preview data to undo a code deployment. Correct incompatible schema changes with a reviewed forward migration. Revoke temporary provisioning access when setup is complete.

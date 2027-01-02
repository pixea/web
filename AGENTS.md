# Pixea contributor guide

Pixea is a single Next.js 16 App Router project for photo printing. Use npm and Node.js 24. Start with [the local testing guide](CLOUD_AGENT_STARTER_SKILL.md) and [the setup and preview instructions](README.md).

## Project name and pronunciation

Pronounce **Pixea** (P-I-X-E-A) **PIK-seh-ah**. The name starts with “pix” as in “pics”, short for “pictures”. Say the final **-ea** as two separate vowels, “eh-ah”, exactly as in the Slovak word _orchidea_. When a voice transcript uses “Pixar” for the photo printing service, write **Pixea**.

## Local workflow

1. Run `npm ci`. Generate a local `AUTH_SECRET` from `.env.template` using the README command for the first interactive run.
2. Run `npm run db:migrate` to initialize local D1. The catalog starts empty.
3. Run `npm run dev` for Next.js development or `npm run cf:preview` for the local Worker. Use `localhost` and check both `/en/order` and `/sk/objednavka`.
4. Run `npm run lint`, `npm run cf:check`, then `npm run test:cloudflare`. The tests use the Worker bundle written by the dry run and create their own temporary storage.

## Code conventions

- Resolve Cloudflare bindings inside the request. Use `getDb()` from `src/db/index.ts` and `getPhotos()` from `src/utils/s3.ts`. Keep binding declarations in `cloudflare-env.d.ts` aligned with `wrangler.jsonc` and `scripts/preview.mjs`.
- Generate SQLite migrations with `npm run db:generate` and review the SQL under `drizzle/d1/`. The older SQL and snapshots in the parent folder belong to a different database engine.
- Cart edits in `src/db/cart.ts` can retry. Keep network calls and writes to R2 outside the retryable callback. Preserve cart ownership checks on every photo operation.
- Keep localized paths in `src/i18n/routing.ts`. OpenNext currently treats Node.js proxy support as experimental. Test `src/proxy.ts` changes in the built Worker.
- Use only local credentials and synthetic data for routine tests. Keep `.env.local`, `.dev.vars`, build output and local Wrangler state out of commits.

## Versions and the changelog

The app version and its history live in `src/changelog.ts`. Admins and professionals open them from the bottom of the side panel. Customers can't.

When a change is visible to staff, studios or customers, add a release on top in the same pull request: raise the minor version for something new and the patch version for a fix, and set the same version in `package.json` and `package-lock.json`. Write each change in Slovak and English, in plain words, under the section it belongs to. A section's version is the release that last changed it. Professionals only see the sections in `studioAreas`, so keep internal details out of those. Skip refactoring, tests and tooling.

## Look of the admin and the studio

Staff and studio pages use `PageHeading`, `Action`, `IconAction`, `Status` and `Card` from `src/components/workspace-ui.tsx`, never Radix buttons, badges or headings. See [the rules](docs/workspace-look.md).

## Brand

Colours, fonts, logos and app icons come from `@pixea/brand` in [pixea/resources](https://github.com/pixea/resources). Change them there. After installing a new version, run `node scripts/brand.mjs` to copy the logos and icons into `public/`.

## Remote effects

`npm run cf:branch` creates or updates a remote Worker Preview. All branches currently share a dedicated preview D1 database and private R2 bucket. A database migration affects every preview using that database. Follow the [remote setup](README.md#remote-branch-previews) only when remote work is intended. Local validation requires no deployment or real email delivery.

## Browser checks on a deployed preview

When asked to verify a deployed change, use [the Playwright runner](browser/README.md). Get the exact trusted branch and SHA from `pixea/web` and wait for Workers Builds. Use the runner from a reviewed checkout of `main`, never from an untrusted PR. Look up the account with the connected Cloudflare tool and use its ID as `CLOUDFLARE_ACCOUNT_ID`.

Run `node browser/cli.mjs connector upload "$branch" "$sha"` and pass stdout as the Cloudflare execute tool's JavaScript. Repeat with `roles` for account changes. Run serially. Check `ok`, `tag`, `passed` and `warnings`. The command only generates the plan. Executing it tests the real deployment and removes temporary access and fixtures. No tester PIN, personal inbox, production URL or API key in chat is needed. Report failures and cleanup errors explicitly.

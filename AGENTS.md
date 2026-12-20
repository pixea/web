# Pixea contributor guide

Pixea is a single Next.js 16 App Router project for photo printing. Use npm and Node.js 24. Start with [the local testing guide](CLOUD_AGENT_STARTER_SKILL.md) and [the setup and preview instructions](README.md).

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

## Remote effects

`npm run cf:branch` creates or updates a remote Worker Preview. All branches currently share a dedicated preview D1 database and private R2 bucket. A database migration affects every preview using that database. Follow the [remote setup](README.md#remote-branch-previews) only when remote work is intended. Local validation requires no deployment or real email delivery.

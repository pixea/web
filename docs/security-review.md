# Security rehearsal for a Pixea release

Use this with [#74](https://github.com/pixea/web/issues/74) and the [first-order rehearsal](release-checks.md). A passing local run covers the assertions below. It cannot certify deployment settings, third-party accounts or the whole application.

## Reproduce the local checks

Use a clean checkout, Node 24, no live credentials and a supported Chromium. If Chromium is already installed, set `CHROMIUM_PATH` to its executable and skip the install command. Run from the repository root.

```sh
git rev-parse HEAD
npm ci
npm ci --prefix browser
npm ci --prefix mcp --ignore-scripts
browser/node_modules/.bin/playwright install chromium
npm audit
npm audit --prefix browser
npm audit --prefix mcp
npm run lint
npm run cf:check
npm run test:cloudflare
npm run test:security
```

Rebuild after every change. The Worker dry run generates the bundle and server action manifest. The tests use disposable D1, private local R2, generated images, a mail sink and simulated providers. The MCP browser flag requires the bundle to exist. Run sequentially. Do not start a hosted preview, contact a bank, send mail or supply a real account. Run a redacted secret scan of tracked files outside the public job log. Keep raw reports, traces, payment records and screenshots out of GitHub.

## Who can do what

| Boundary | Allowed actions | Limits and end of access |
| --- | --- | --- |
| Browser → guest bag | A guest uploads, edits, downloads and removes their own bag items. | A separate browser has no grant. Verification links the intended bag to the account. Old phone pairing links are retired. |
| Verified customer → shop | Read and change their profile and bag, submit a reviewed order, access their receipts, invoices and eligible files, submit corrections and feedback. | The order snapshot stays intact. A replacement has its own record. File expiry and order history are separate. |
| Photographer → studio → invitee | The owner manages their own galleries, branding, originals and sharing. A current invitee can select, download and order the shared photos. | A second studio cannot manage the first. Revocation ends access through that share. Existing downloads and separately authorized orders have their own lifetimes. |
| Admin → back office | Verified Admin can manage users, fulfil orders, download print files, handle payments and export accounting data. | Photographer is independent. A dual-role user gets their own studio. Both staff fixtures have the same shop privileges. |
| Client → Customer, Studio or Admin MCP → shop operations | The client acts for the consenting principal within one audience. Private production also requires beta membership. Use the same ownership, quote and confirmation rules as the web UI. | An invitation alone grants no staff or studio permission. Recheck the grant and role on renewal. Keep suggestions, filenames, messages and tool output separate from approval. |
| Worker → private storage and providers | D1 holds business records and references. R2 holds originals and previews. The cleanup job reconciles references, deadlines and holds before deletion. | [Retention](photo-retention.md) governs removal. Restoring D1 alone cannot recover deleted bytes. Use synthetic data in the shared preview. |

Treat each provider as a separate boundary. Review the minimum fields, account scope, retention and reconciliation method for Resend (verification and order mail), Google (identity), model providers (order descriptions and optional branding), Fio (payments), Packeta (shipping) and Verteco (issued documents). See [payments](fio.md), [invoices](invoices.md), [eFaktúra](verteco.md), [galleries](private-galleries.md) and [MCP](../mcp/README.md).

## Repeatable allow and deny checks

The files below are relative to the repository root. Each suite creates its own fixtures. Compare the observed outcome with both columns. A timeout, skip or missing assertion leaves the corresponding check open.

| Synthetic actors and evidence | Allow | Deny or preserve |
| --- | --- | --- |
| Guest A and independent browser B · `browser/journey.mjs`, `browser/phone.mjs` | A reloads the same uploaded photo. | B cannot read the original or thumbnail. A retired QR link cannot reopen the bag. |
| Verified customers A and B · `browser/identity.mjs`, `browser/invoices.mjs` | A recovers an order and reads their PDF. | B cannot claim A's receipt or PDF. Expired and used links do not transfer ownership. |
| Studio A, Studio B, guest and invitee · `browser/galleries.mjs` | A prepares a private delivery. A valid invitee can select and download. | B and outsiders cannot manage A's files. Stop sharing and verify the previous link no longer works. |
| Admin, Admin + Photographer, unverified user · `tests/account-roles.test.mjs` | Compare web permissions and database decisions. Only the dual-role staff member has studio access. | Unverified elevated roles confer no access. Removing beta access leaves unrelated roles and users unchanged. |
| Customer, Studio, Admin and revoked clients · `mcp/remote.test.mjs`, `mcp/journey.mjs` | Discover the intended tools, compare web and client state, renew a current connection. | Wrong audience, missing approval, stale state and revoked access must not authorize work. Check retries produce only the intended effect. |
| Staff and customer · `browser/staff.mjs`, `tests/accept.test.mjs`, `tests/refunds.test.mjs`, `tests/invoices.test.mjs` | Review print copies, accept the current revision, reconcile payments and issue a numbered document. | Preserve the accepted snapshot, refund limit and document number across conflicts and retries. |
| Cleanup and provider jobs · `tests/retention.test.mjs`, `tests/staff-messages.test.mjs`, `tests/verteco.test.mjs` | Process eligible items once and reconcile uncertain results. | Keep holds and later references. Do not send live events from preview or duplicate an uncertain submission. |

## Recover a local bag

Run `node --test browser/journey.mjs` after the build. A fresh shop receives the synthetic guest row first. The original must remain unavailable until the private bucket is restored. The owner must then receive byte-identical originals and thumbnails with private, no-store caching. An independent browser must still receive a 404 for both. The test also checks that the mail sinks stay empty.

This small, idle fixture tests application behavior after a logical restore. For operational sign-off, the release owner must separately restore an approved snapshot in an isolated environment, reconcile D1 references with R2 versions and reapply later consent withdrawals, expired shares and role changes. Keep scheduled jobs and provider delivery paused during that exercise. Record the recovery point, elapsed time, last confirmed writes and compatible Worker revision. Follow [recovery](release-checks.md#recovery) before resuming.

## Release record

Use [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/releases/tag/v5.0.0_release) requirement IDs. In restricted tracking, record the reviewer, UTC time, revision and tree, environment, applicable requirement, observed result and evidence. Use **pass**, **fail**, **deferred** or **not applicable** with a reason. Do not infer a full ASVS level from the local checks.

For every open finding record severity, customer impact, version, responsible owner, mitigation and due date. Retest the affected case and its opposite on the integrated revision. Record the residual risk, named decision-maker and next review date before approval. Share only aggregate results and the release decision in [#56](https://github.com/pixea/web/issues/56) and #74.

| Change | Repeat before release |
| --- | --- |
| Login, roles, invitations, MCP audience or tools | Identity and role rows, all three client journeys, revocation, provider MFA and staff offboarding. Repeat [#73](https://github.com/pixea/web/issues/73) with approved clients before widening access. |
| Uploads, private domains, delivery or retention | Guest and studio rows, archive and retention suites, cache and host policy, expiry, holds and a paired D1/R2 restore. See [#53](https://github.com/pixea/web/issues/53) and [#175](https://github.com/pixea/web/issues/175). |
| Prices, orders, mail, payment or invoice provider | Staff and job rows, `npm run test:checkout`, callback verification, retry and reconciliation with approved provider fixtures. See [#63](https://github.com/pixea/web/issues/63) and [#65](https://github.com/pixea/web/issues/65). |
| Build, binding, route, credential or dependency | Clean install, all three audits, redacted scan, full rebuild and regression suites. Compare actual Access, TLS, storage and CI policy with [infrastructure](../infra/README.md). Rehearse rotation, alerts and rollback with the release owner. |

# Three MCP servers, one Pixea API

The web app and MCP tools call the same TypeScript operations. The operations own data access and business rules. The adapters identify the caller and format the response for a page or an agent. The target is full UI parity for each audience in [#73](https://github.com/pixea/web/issues/73).

**Reconnecting after the rename** — Remove the old Professionals or Back Office connection in your client and add Pixea Studio or Pixea Admin using the matching URL below. Approve a fresh OAuth connection. The old addresses, scopes and tokens no longer work. Pixea Customer is unchanged.

## Private production

Production requires both access to the private storefront and an invitation for a verified Pixea account. The storefront and Pixea email addresses can differ. Sign in at [Pixea](https://pixea.sk/en/auth) with the invited account, then add a remote Streamable HTTP server with OAuth and dynamic registration. Guest carts are available on dev only.

| Connection | Server | Who can approve |
| --- | --- | --- |
| Customer | `https://pixea.sk/mcp/customer` | Any invited, verified Pixea account |
| Studio | `https://pixea.sk/mcp/studio` | An invited account with Photographer |
| Admin | `https://pixea.sk/mcp/admin` | An invited account with Admin |

The connection page requires a valid signed Cloudflare Access assertion for the private storefront. Pixea checks the account and role separately. Tools read real production records. Treat messages, order changes and financial actions as live. Use dev for test data. Review the callback, audience and proposed changes in the protected browser. [Revoke a connection](https://pixea.sk/api/connections) in the same browser identity. Remove the account from the beta as part of removing tester access. Existing web feature switches, checkout requirements and staff permissions still apply.

### Connection lifetime on dev and production

Access tokens last up to 15 minutes. A successful refresh replaces both tokens and resets the idle timeout. Save the new pair together. Tool calls alone do not extend the connection. Background renewal keeps working until the review date, measured from the original browser approval.

| Connection | Idle timeout | Reconnect after approval |
| --- | ---: | ---: |
| Customer | 180 days | 365 days |
| Studio | 90 days | 180 days |
| Admin | 30 days | 90 days |

Open **My account → MCP → Manage connections** to see both deadlines. Pixea shows a reminder in Connected apps during the last seven days before review. Reconnect in the client’s settings, check the account and permissions in Pixea and approve again. For example, an Admin renewal on day 25 normally extends access to day 55. A renewal on day 85 only extends access to day 90.

A client may renew in the background. The OAuth authorization server advertises `offline_access` and returns it in the granted scopes when requested. Clients such as Gemini can also refresh when they only requested the audience scope. Protected resource metadata, bearer challenges and tool declarations only use `pixea.customer`, `pixea.studio` or `pixea.admin`.

Pixea checks identity, role and production beta membership again on renewal. After revocation or expiry, connect again in the client. Existing renewable connections use their original approval date. Older fixed-term connections keep the deadline they were given (24 hours on production, seven days on dev).

### Managing invitations

[Migration 0026](../drizzle/d1/0026_mcp_beta.sql) starts with an empty list. In **Users**, open a verified account, select **MCP private beta** and save. The badge in the list is searchable. The reviewed Admin tool `save_user` accepts the same optional `mcpBeta` boolean. The `users` tool reports membership. Keep the roster out of Git. Membership belongs to one environment and grants no roles or Cloudflare access.

Invited people can open **My account → MCP** for their available servers, copy a URL, follow the ChatGPT or Gemini instructions and manage their connections. Pre-beta production connections need new consent. Clearing the checkbox or changing the verified address revokes production grants, outstanding approvals and connection drafts. Reinviting the account requires new consent.

## Connect on dev

Dev uses its own membership list for the setup tab. Its existing guest and verified role-based flows stay available for testing.

Use one remote Streamable HTTP connection per audience. Choose OAuth with dynamic registration. The dev issuer accepts ChatGPT and Google account-linking redirects. The browser step still requires Cloudflare Access. First sign in to [the dev site](https://dev.pixea.sk/en/auth) as the intended tester. Approve only the requested audience and expected callback. A customer can instead connect a guest cart from the same browser.

| Audience | MCP URL | First test |
| --- | --- | --- |
| Admin | `https://dev.pixea.sk/mcp/admin` | List new jobs and show the first one's crop and copies. |
| Customer | `https://dev.pixea.sk/mcp/customer` | Quote four copies of one 10 × 15 cm print and three of another. |
| Studio | `https://dev.pixea.sk/mcp/studio` | Create a private gallery, upload a test photo and select its cover. |

Use synthetic images and test details. Preview data persists. The persistent dev Worker provides a test courier and payment on collection. The regular restrictions on bank transfers, invoices and external messages remain. In ChatGPT add a custom MCP server. In Gemini use a custom connected app if your account and region support it.

- [Manage or revoke individual connections](https://dev.pixea.sk/api/connections). The OAuth flow binds a single-use two-minute code to its client, callback, resource and S256 proof. Discovery and calls check the active role.
- [Tool inventory](coverage.mjs) maps the pages to each remote server. [Shared request context](../src/lib/request-actor.ts) supplies the actor to the same web operations. A Customer connection cannot invoke Admin operations even for an administrator.
- [Private approvals](../src/mcp/reviews.ts) expire in ten minutes. Open the link in the connected browser, verify the proposed change and approve once. Then call `review_status` with the returned ID. After approval, the connection can check the result for up to an hour, limited by the grant lifetime. Use `recover_order` with the quoted revision for an uncertain checkout.
- Staff use `update_order` to advance an order. The [same fulfilment checks](../src/shop/lifecycle.ts) apply to the website and Pixea Admin, including when a correction opens after review. Wait for the customer to submit outstanding corrections before marking an order delivered. An update with a note leaves customer replies unread. Use `resolve_replies` with the last reply you read. Refresh the order if an approval fails. An `export_month` link is returned only for a saved edition. Request a new review if the month changed.
- [Photo uploads](../src/mcp/upload.ts) accept supported ChatGPT attachment downloads. Omit the file in Gemini or when only a preview is available and use the protected Pixea picker. The picker accepts up to 32 MiB in total, with a 20 MB limit per gallery photo. For larger orders, additional print formats and multipart originals use the returned `fullUploader` URL. It opens the same item in the web editor with the normal account limits. Read `print_item` to check dimensions and get protected download links. Originals stay in the authenticated browser.
- Optional [MCP Apps UI](../src/mcp/card.tsx) shows quotes, orders, galleries and print previews. Widget thumbnails stay out of the model text. Keep a text result for clients without UI support.

## Switching between web and chat

Refresh tools in the client after updating dev. The SDK on dev advertises 54 Admin tools, 46 Customer tools and 16 Studio tools. Numbers count registrations, including tools with the same name on several servers.

- **Slovak delivery** — Read `shop_details.delivery` and use the staff-only `save_delivery_settings` review to replace Packeta, DPD and COD amounts in cents plus the complete list of free pickup locations. The web form and staff approval share [saveDelivery](../src/shop/settings/delivery.ts). Customers use `shop_information.locations` for `personal`, `find_pickup_points` for `zbox` (Packeta branches and boxes) or a Slovak address for `courier`. Include the recipient’s full name in `recipient` for both carriers.
- **Admin** — Start with `shop_capabilities`. `changelog` gives the app version and what changed. Studio has the same tool, limited to galleries and the shop. Read `shop_details` for current values, revision, locked fields and paged change history. Send the entire flat record to `check_shop_details` and review the normalized changes. Request `save_shop_details` with that revision. The administrator types the confirmation on Pixea. An intervening save or invoice lock can prevent the change. Use `accounting_versions` for archived monthly editions and `order_documents` for invoice PDFs, delivery reports, correction targets and eligible refunds. The same [document panel](../src/shop/invoices/panel.ts) and [shop settings](../src/shop/settings/actions.ts) serve both surfaces.
- **Dev restrictions** — Live bank matching, invoice issuance, refunds, external mail, the support inbox and test-only reward configuration keep their web restrictions. A disabled operation cannot be activated by MCP. If provider drafting is unavailable, the connected assistant can read `product_draft_schema`, compose values, validate them through the same tool and request approval via `save_product`.
- **Customer** — Open the web cart using the link in `cart`. In checkout or an invited gallery select the connected app and choose **Send** or **Load**. The browser never sends unfinished forms on each keystroke. `checkout_draft` and `save_checkout_draft` exchange a partial form, including blank strings. `shared_photos` and `save_favourites` exchange ascending zero-based photo indexes for one gallery revision. Pass the selected indexes to `print_selection` or `download_selection`. A saved draft is encrypted, bound to one connection and cart or gallery revision, and accessible for at most 24 hours. Clearing the app copy leaves the local form untouched. Checkout always requires a fresh review.
- **Invitations** — Use `open_invitation` and paste the link only on Pixea. Signed-in customers can also open a gallery normally before calling `shared_galleries`. Guest invitations are specific to the chosen connection. Access is checked against the host, active photographer, live share and deadline. On dev, newly shared galleries use the protected dev host even when the studio has a slug.
- **Studio** — Inspect `gallery` for remaining capacity and unfinished uploads. Retry with `upload_photo` and `pendingId` using the original filename and size. To cancel use `manage_gallery` with `remove`. Share privately and copy the link at `manageAt`. An expiry extension uses the existing deadline and preserves the gallery revision. Use `save_studio` with `pickLogo` to attach a PNG or JPEG under 500 kB during approval. `client_selections` lists what clients picked with their notes, `finish_selection` marks one as done. `studio_clients`, `studio_orders` and `studio_prices` match the Clients, Orders and My price list pages. The name across previews is drawn in the photographer’s browser, so switch it on in Pixea. Use `edit_gallery` with `details` for the client and permissions and with `section` for named parts.

## Web-only behaviour

- Staff use `stock_report` to see how much material is left and how long it lasts, and `change_stock` to record a count or a delivery, mark materials as ordered or save a supplier. The [same rules](../src/shop/stock.ts) apply on the website.
- Staff use `payments` for transfers to place, unpaid orders and the latest bank movements, and `remind_payment` to email a customer who has not paid.
- Staff use `arrange_products` for the order of products in the shop and `show_product` to show or hide one.
- Staff use `team_note` and `save_team_note` for what the team should remember about an order or a customer.
- Staff use `search_shop` to find orders, accounts, messages and products with one query.
- Staff use `feedback_report` to see what customers praise and criticise and what feedback discounts bring, and `label_feedback` to correct the topics of one response.
- `postpone_problems` puts problems off until the shop opens tomorrow, using the keys from `attention`. `add_customer` creates an account for somebody who orders by phone. `mark_month_sent` notes which version the accountant has. Handing a cart to a customer, restoring a product version and reading the bank early stay on the website.
- Staff use `shop_settings` to read opening hours, time limits, margin limits, payment methods, email texts and ready answers, and `save_shop_setting` to replace one of them. The [same rules](../src/shop/settings/preferences.ts) apply on the website.
- Staff use `dispatch_queue` to see what to pack and send, and `update_dispatch` to mark an order packed, unpack it, hand it over or mark it delivered. The [same rules](../src/shop/dispatch.ts) apply on the website. Handing over and delivery email the customer right away.
- Staff use `production_queue` to see what is left to print and `update_production` to start, finish or reopen an item, report a spoiled print or mark it reprinted. The [same rules](../src/shop/print-queue.ts) apply on the website. Finishing the last item moves the order to dispatch and emails the customer immediately.
- On the website a new order status waits five minutes before its email leaves, so staff can undo it. Both use [the same fulfilment operation](../src/shop/fulfilment.ts). `update_order` is already approved on Pixea, so its email leaves immediately and has no undo. There is no tool to undo or release a change made on the website.
- An administrator switches their own [shop alerts](../src/shop/staff-alerts.ts) on or off under My account. There is no tool for this.

## Interpreting results

A direct tool failure has `isError` and a safe error code and message. A successful `review_status` call reports the state of the requested action, including a rejected or declined request. Only `completed` confirms execution. A queued message still awaits delivery. A preview has no external effect.

Approving a request replaces the original arguments with an encrypted receipt in the same conditional write that consumes the approval. If saving the final result is interrupted, check `review_status` again. Pixea checks the connected buyer's checkout, order replies, order updates, outgoing messages or saved accounting report against the receipt. A confirmed match includes `recovered: true`.

For other actions or missing evidence, keep checking while the state is `processing`. If it becomes `needs_verification`, open `verifyAt` in the same account and inspect the actual record first. The form only records the user's finding as `verified_applied` or `verified_absent`. Leave it unresolved if uncertain. No recovery path repeats a write. Never retry an uncertain operation automatically.

## Deployment and verification

1. Use the normal reviewed main deployment. [Migration 0021](../drizzle/d1/0021_mcp_connections.sql) creates the grant and review tables. [Migration 0022](../drizzle/d1/0022_mcp_drafts.sql) adds private draft transfers. [Migration 0026](../drizzle/d1/0026_mcp_beta.sql) ties live grants to invited logins. These migrations preserve legacy dev records. [preview.sql](preview.sql) is a test fixture for that legacy schema. Never apply it manually to production.
2. Verify the commit, Worker version, DB fingerprint, D1 journal and each environment's bindings. Production requires `PIXEA_MCP=private`, the production environment, the exact apex origin and the rate limiter. The dev issuer works only on `dev.pixea.sk`. Feature previews stay closed.
3. On the existing private storefront Access application, preserve all policies and the Resend webhook. The only additional public overrides are the exact [machinePaths](paths.mjs). No wildcard or browser path is required. Discovery and registration are public. Tool calls require a scoped bearer token. Browser consent, approvals and uploads require Access. Check each challenge, issuer, registration, protected redirect and an unauthenticated tool call. Use disposable storage for approved writes.
4. To stop external access immediately, remove only those machine path overrides. Preserve the webhook and the tester policy. Verify Access redirects. Disable the production binding on the next release to stop even authenticated use. Revoke outstanding grants before reopening if needed. Leave the additive schema in place.

After installing both npm projects, run `npm run cf:check` then `node --test mcp/remote.test.mjs` to exercise HTTP discovery, OAuth, rejection, refresh, SDK calls, photo transfer, gallery management, checkout, production and revocation against the built Worker in disposable storage. Worker tests skip when the bundle is absent. Production-mode tests cover the disabled default, explicit private rollout, signed browser consent, invitation checks, role changes, expiry, removal, revocation and host isolation. They use local signing fixtures and a disposable Worker.

After Allow or Decline, the Pixea page opens the registered OAuth callback automatically. If automatic navigation is disabled, use **Continue** on that page. Start a fresh connection if the two-minute code has expired.

## Shared architecture

```mermaid
flowchart TD
  Web["Next.js pages and actions"] --> API["Shared Pixea operations"]
  Customer["Pixea Customer MCP"] --> API
  Studio["Pixea Studio MCP"] --> API
  Admin["Pixea Admin MCP"] --> API
  API --> D1["D1 records"]
  API --> R2["Private R2 photos"]
  API --> Mail["Mail queue"]
```

The Streamable HTTP routes on the existing Worker are `/mcp/customer`, `/mcp/studio` and `/mcp/admin`. Resolve bindings in the request and call the shared operations directly. Keep each server's tool registration, instructions, OAuth resource and grants separate. An invitee choosing photos uses the customer connection. A photographer managing the same gallery uses the Studio connection. Staff edit the complete `roles` list through `save_user`. Include `customer` plus either or both of `photographer` and `admin`. Both elevated roles require a verified address. Removing either role revokes the corresponding MCP grant. Removing Photographer permanently closes active invitations. See [account roles](../docs/account-roles.md). A person with multiple roles can connect each independently.

The Studio tool `suggest_brand` can read an optional public HTTPS homepage and suggest a name, tagline, colours and type style. By default this uses local parsing. Only with the photographer’s explicit request, set `ai` to true to send selected homepage details and/or the saved studio logo (`useSavedLogo`) to OpenAI for three draft styles. Each AI suggestion includes an open heading font. Review the suggestions before passing any to `save_studio`. Use the returned `typography` ID or another family from the tool schema. The original `modern`, `classic` and `minimal` presets remain valid. A saved website link is public.

Both the hosted and offline servers import [shared read definitions](../src/mcp/reads.ts), including quote, pickup and shipping logic. Both accept a product ID or a localized slug for quotes. Supplying both requires them to identify the same product. The hosted response keeps fields used by the interactive editor. The SDK demo exposes a smaller read-only view.

## Offline demo reads

| Server | Tool | Shared web operation |
| --- | --- | --- |
| Customer | `list_products` | [listPrintProducts](../src/shop/print-products.ts) supplies the order editor's localized, available products. The tool exposes sizes, limits and choices. |
| Customer | `shop_information` | [contactDetails](../src/lib/shop-content.ts) and [deliveryFees](../src/shop/delivery.ts) supply public support and available delivery and payment pairs. |
| Customer | `find_pickup_points` | [matchPoints](../src/shop/locations.ts) searches town, street and postcode. Results come in pages of 20. |
| Customer | `quote_prints` | [quoteItem](../src/utils/pricing.ts) and deliveryFees calculate a single line in euro cents. A quote excludes other items, account prices and rewards. |
| Studio | `list_galleries` | [listGalleries](../src/studios/gallery-list.ts) checks the Photographer role, limits rows to the owner and derives sharing status. Expired entries omit the management ID. No invitation secret, photo or studio setting is returned. |
| Admin | `pending_orders`, `order_history` | [listStaffOrders](../src/shop/staff-orders.ts) enforces the web queue permission, ordering, stage filter and pagination. The tools expose references, stages, payment flags and cancellation state in history. |

For individual prints use one copy count per photo. Four plus three yields seven prints. For a set, repeat the set count for each photo. Two photos with three copies each yield three sets. When checkout is paused, an item quote still works and there are no shipping options.

## Run locally

Use Node 24 from the repository root.

```sh
npm ci
npm ci --prefix mcp
npm test --prefix mcp
```

Connect a local MCP client over stdio with command `node` and the absolute path to [demo.mjs](demo.mjs) followed by exactly one audience argument. Each process starts its own disposable Miniflare D1 database using the current migrations. Demo permissions and records are synthetic. Shipping is disabled. No Pixea account, public listener or Cloudflare credentials are needed.

| Argument | Try this request |
| --- | --- |
| `customer` | What would four copies of one 10 × 15 cm print and three of another cost? |
| `studio` | Which of my galleries are shared, private or expired? |
| `admin` | Show processed jobs, then check cancelled orders in history. |

To verify the same records across surfaces, run `npm run cf:check`, follow the [browser setup](../browser/README.md#local-development) and run `PIXEA_MCP_BROWSER=1 node --test --test-concurrency=1 mcp/remote.test.mjs mcp/journey.mjs` with local Chromium. These checks cover gallery edits in both directions, the staff inbox, stale reports and lost approval results. They use synthetic accounts and disposable D1 and R2 storage.

## Adding a capability

1. Extract the operation from the page, action or route into the relevant domain module. Accept a trusted caller and explicit inputs. Keep Next.js cookies, redirects and MCP objects in the adapters. Keep ownership, validation, prices, feature switches and effects in the operation.
2. Call it from the UI and the appropriate server. Return only the fields needed for that task. Test both outcomes and denials against the same records. The local private read adapter expects a fresh trusted connection on every check. It checks audience, scope, expiry and identity before and after the operation. The demo supplies synthetic grants. It cannot authenticate a remote caller.
3. Update [coverage.mjs](coverage.mjs), [actions.mjs](actions.mjs), this guide and the tests in the same change. The [source checks](parity.test.mjs) scan page paths, exported and inline Next server actions, API methods and named action and operation form commands. Document any browser credential step or internal endpoint explicitly. The [built SDK checks](remote.test.mjs) compare real discovery on each server and verify specific schema fields and operation variants. The browser CI job requires the Worker bundle. Cover new client-only controls, business rules and failure paths with behavioural tests as static discovery cannot infer their meaning.

## Before wider distribution

Keep the storefront and authorizations private. The broader rollout still requires the [security review](https://github.com/pixea/web/issues/74), cost measurements and provider checks. Validate client attachment handoffs and original dimensions on real devices, review all remaining browser-only steps, and test enabled live workflows separately. Assess ChatGPT directory submission and Google Connected Apps eligibility for the shop separately. Keep Pixea Admin private. Muse is on hold.

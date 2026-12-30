# Three MCP servers, one Pixea API

The web app and MCP tools call the same TypeScript operations. The operations own data access and business rules. The adapters identify the caller and format the response for a page or an agent. The target is full UI parity for each audience in [#73](https://github.com/pixea/web/issues/73).

**Current status.** Seven read-only tools run locally on synthetic data. The live Worker has no MCP endpoint. The web pages already use the shared reads below. Orders, uploads and gallery edits still require the web UI.

```mermaid
flowchart TD
  Web["Next.js pages and actions"] --> API["Shared Pixea operations"]
  Customer["Pixea customer MCP"] --> API
  Professionals["Pixea Professionals MCP"] --> API
  Staff["Private staff MCP"] --> API
  API --> D1["D1 records"]
  API --> R2["Private R2 photos"]
  API --> Mail["Mail queue"]
```

The proposed Streamable HTTP routes on the existing Worker are `/mcp/customer`, `/mcp/professionals` and `/mcp/staff`. Resolve bindings in the request and call the shared operations directly. Keep each server's tool registration, instructions, OAuth resource and grants separate. An invitee choosing photos uses the customer connection. An approved photographer managing the same gallery uses the Professionals connection. Staff approve photographers through the private back office. A person with multiple roles can connect each independently.

## Implemented reads

| Server | Tool | Shared web operation |
| --- | --- | --- |
| Customer | `list_products` | [listPrintProducts](../src/shop/print-products.ts) supplies the order editor's localized, available products. The tool exposes sizes, limits and choices. |
| Customer | `shop_information` | [contactDetails](../src/lib/shop-content.ts) and [deliveryFees](../src/shop/delivery.ts) supply public support and available delivery and payment pairs. |
| Customer | `find_pickup_points` | [matchPoints](../src/shop/locations.ts) searches town, street and postcode. Results come in pages of 20. |
| Customer | `quote_prints` | [quoteItem](../src/utils/pricing.ts) and deliveryFees calculate a single line in euro cents. A quote excludes other items, account prices and rewards. |
| Professionals | `list_galleries` | [listGalleries](../src/studios/gallery-list.ts) checks photographer approval, limits rows to the owner and derives sharing status. Expired entries omit the management ID. No invitation secret, photo or studio setting is returned. |
| Staff | `pending_orders`, `order_history` | [listStaffOrders](../src/shop/staff-orders.ts) enforces the web queue permission, ordering, stage filter and pagination. The tools expose references, stages, payment flags and cancellation state in history. |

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
| `professionals` | Which of my galleries are shared, private or expired? |
| `staff` | Show processed jobs, then check cancelled orders in history. |

To verify the same records across surfaces, run `npm run cf:check`, follow the [browser setup](../browser/README.md#local-development) and run `node --test mcp/journey.mjs` with local Chromium. This check creates and renames a gallery in a browser while a connected MCP client reads from that Worker's disposable D1. The next tool call must see each change.

## Adding a capability

1. Extract the operation from the page, action or route into the relevant domain module. Accept a trusted caller and explicit inputs. Keep Next.js cookies, redirects and MCP objects in the adapters. Keep ownership, validation, prices, feature switches and effects in the operation.
2. Call it from the UI and the appropriate server. Return only the fields needed for that task. Test both outcomes and denials against the same records. The local private read adapter expects a fresh trusted connection on every check. It checks audience, scope, expiry and identity before and after the operation. The demo supplies synthetic grants. It cannot authenticate a remote caller.
3. Update [coverage.mjs](coverage.mjs), this guide and the tests in the same change. The last column tracks gaps. CI checks route coverage and the exact server for each tool. It cannot detect a new action added to an existing page. Review these changes explicitly.

## Before live use

- Resolve web sessions and [MCP grants](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) into the same trusted caller. Validate the server-specific resource, current account, host, tenant and object permissions. Authenticate before private discovery. Add individual client setup, review and revocation. Test guests, invitations, two studios, two buyers and different staff permissions.
- Use the existing upload and cart operations for client attachments. Scope transfers to the intended cart or gallery, validate file limits and stream bytes to private storage. Do not pass permanent file URLs, invitation secrets or binary data through chat. Respect proof and expiry restrictions.
- Let a customer open a web cart in chat and vice versa. A checkout review must identify the exact cart revision, delivery, fees, terms and total. Require fresh approval on change. Reuse the web acceptance and retry mechanism. Apply equivalent review and audit rules to sharing, messages, fulfilment and refunds.
- Complete [#74](https://github.com/pixea/web/issues/74) and measure requests, CPU, D1 and R2 usage under expected load before enabling any connection. The design assumes the existing plan and the client's model. Local tests cannot establish the cost of live traffic.
- Prepare the customer listing first. Verify [ChatGPT submission](https://developers.openai.com/plugins/deploy/submission), [commerce and privacy](https://developers.openai.com/plugins/plugin-guidelines) and [Muse connector review](https://platform.muse.ai/) with a stable HTTPS endpoint and synthetic review accounts. Keep client-specific file and confirmation handoffs in adapters. Evaluate a separate Professionals listing. Keep staff access private.

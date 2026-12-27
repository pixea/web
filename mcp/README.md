# Local MCP checks

Run `npm ci` in the repository root, then `npm ci --prefix mcp` and `npm test --prefix mcp`. The official TypeScript SDK connects a client and server over paired in-memory transports. Both data providers are synthetic. These checks require no Cloudflare requests, account access, deployment or credentials.

## Read-only tools

| Tool | What the client receives |
| --- | --- |
| `list_products` | Public localized products, sizes, file limits and available options |
| `shop_information` | The site’s public support contacts and paths, plus available delivery and payment pairs with fees in cents |
| `find_pickup_points` | Up to 20 public destinations per page using the editor’s town, street and postcode matching |
| `quote_prints` | Quantity and item price from the editor, with optional delivery, payment fee and total for that line |
| `pending_orders` | Staff only. Pending references, payment flags and stages, optionally filtered by stage |

Supply the public catalog for the chosen locale and the shop’s validated delivery settings. An absent delivery configuration allows item estimates and offers no checkout methods. A selected destination must still be available at quote time. For a set, repeat the same number of sets for each photo. Four copies and three copies of separate prints count as seven, while two images in three sets count as three sets. A single-line estimate excludes rewards and other cart items.

The staff provider must honor the requested scope. The server checks authorization before the query and again before returning the result. Tests revoke a connection between calls and during a read.

[Coverage](coverage.mjs) records the role, UI paths, tested tools and remaining work. An empty tool list means the feature is missing. The test rejects unmapped pages, missing registered tools and unlisted tools. It cannot infer a new button on an existing page. Review new actions in each UI change.

## Before a live connection

Keep both servers disconnected until per-user authorization, client setup, revocation and isolation tests are in place. Require confirmation tied to the exact proposed change and a durable retry key before creating orders, sending messages or changing payments. Shared credentials are unsuitable. Exercise the same session and invitation rules as the UI. Measure requests, CPU, database reads and writes, and storage at the expected load against the current plan. Zero remote traffic in these tests supplies no estimate of production cost.

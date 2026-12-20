# Ordering and fulfillment

## Shop setup

Apply the D1 migrations before starting the app. A new shop has no products, rates, payment credentials, or staff. The local samples in `tests/sample.sql` are for a disposable database only.

1. Sign in with an administrator account. Use Products to publish at least one product with names, slugs, sizes, and a pricing formula. The first active product by creation date and ID is the default for generic uploads. Product links preselect a specific product. Choose one common size and set defaults for any required options that can be skipped.
2. Set `PIXEA_DELIVERY` to a JSON object with the methods you offer. The supported keys are `zbox`, `pickup`, `post`, and `courier`. Each has a shipping fee in euro cents and a `cod` fee in cents. Use null to disable payment on delivery for that method. Customers enter collection points manually. The courier form supports browser autofill.
3. For direct transfers, configure `PIXEA_BENEFICIARY` and a valid Slovak `PIXEA_IBAN`. Without these, only delivery methods that support payment on delivery appear. Staff confirm receipt or collection manually. See [card payment research](card-payments.md) before considering other methods.
4. Configure `AUTH_URL` as the canonical origin without a trailing slash, `AUTH_SECRET`, `AUTH_RESEND_KEY`, and `PIXEA_STAFF_EMAIL`. Verify the sender in Resend. The customer link uses Auth.js email verification and defaults to 24 hours. Set `PIXEA_LINK_HOURS` to change it, up to 48 hours. Unsent notifications can be retried from the staff order detail. No background polling is required.
5. Supply reviewed Markdown for `PIXEA_TERMS_EN`, `PIXEA_TERMS_SK`, `PIXEA_PRIVACY_EN`, and `PIXEA_PRIVACY_SK`. Verify merchant and contact details before publishing. Google and Facebook login are optional and require both the relevant Auth.js provider ID and secret. Email verification controls access to previous guest orders.
6. Grant partner access with the photographer setting on a user. Partners create galleries from their account. Anyone with the random link can preview and download the originals, including without a purchase. Printing a selection references the same R2 objects. A storage retention policy must account for references from carts, galleries and completed orders.

## Prices and reporting

Amounts shown at checkout are computed on the server. Formulas use euros and dimensions in millimetres. Use `files.totalPieces` for the sum of individual copy counts on photo products or the set count on composite products. `files.count` counts source files. `files.pieces` is the batch quantity. Example materials can apply per piece, per file, per line or per square metre. An optional size or option filter limits the rule to matching selections.

A total formula continues to work on its own. A margin formula adds to the base cost, which defaults to the matching material estimate. Override the base using the base cost formula. Variables include `materialCost` and, inside the margin formula, `baseCost`. An unpriced product cannot be submitted. Each line in an order retains its choices, quantities, names, prices and estimated materials.

A customer reduction removes a percentage of the positive difference between standard price and known base cost. At a €100 price and €60 cost, 50% reduction charges €80. No reduction applies without a known base. Feedback rewards are disabled until configured. The threshold is evaluated against the final order total including fees when feedback is submitted. The highest available reward for the verified checkout email applies once to product prices after customer pricing. Shipping and payment fees are excluded from redemption.

Staff record actual usage and unit costs separately. Enter a zero unit cost for a confirmed free material. Missing actual costs keep the aggregate margin incomplete. The report uses UTC submission dates and sales after discounts, excluding shipping and collection fees. It includes accepted orders regardless of settlement. It does not measure operating profit.

## Scope of this branch

The migration targets an empty shop. It adds order snapshots and references without rewriting old rows. The staff list identifies older rows without snapshots separately. Historical imports, production cutover, live card acquisition, bank reconciliation, live carrier location search, and final legal copy remain outside this build.

# Ordering and fulfillment

## Shop setup

Apply the D1 migrations before starting the app. A new shop has no products, rates, payment credentials, or staff. The local samples in `tests/sample.sql` are for a disposable database only.

1. Sign in with an administrator account. Use Products to publish at least one product with names, slugs, sizes, and a pricing formula. The first active product by creation date and ID is the default for generic uploads. Product links preselect a specific product. Choose one common size and set defaults for any required options that can be skipped.
2. Set `PIXEA_DELIVERY` to a JSON object with the methods you offer. The supported keys are `zbox`, `pickup`, `post`, and `courier`. Each has a shipping fee in euro cents and a `cod` fee in cents. Use null to disable payment on delivery for that method. Customers enter collection points manually. The courier form supports browser autofill.
3. For direct transfers, configure `PIXEA_BENEFICIARY` and a valid Slovak `PIXEA_IBAN`. Without these, only delivery methods that support payment on delivery appear. Staff confirm receipt or collection manually. See [card payment research](card-payments.md) before considering other methods.
4. Configure `AUTH_URL` as the canonical origin without a trailing slash, `AUTH_SECRET`, `AUTH_RESEND_KEY`, and `PIXEA_STAFF_EMAIL`. Verify the sender in Resend. The customer link uses Auth.js email verification and defaults to 24 hours. Set `PIXEA_LINK_HOURS` to change it, up to 48 hours. Unsent notifications can be retried from the staff order detail. No background polling is required.
5. Supply reviewed Markdown for `PIXEA_TERMS_EN`, `PIXEA_TERMS_SK`, `PIXEA_PRIVACY_EN`, and `PIXEA_PRIVACY_SK`. Verify merchant and contact details before publishing. Google and Facebook login are optional and require both the relevant Auth.js provider ID and secret. Email verification controls access to previous guest orders.
6. Grant partner access with the photographer setting on a user. Partners create galleries from their account. Anyone with the random link can preview and download the originals, including without a purchase. Printing a selection references the same R2 objects. A storage retention policy must account for references from carts, galleries and completed orders.

## From photos to checkout

A product link opens the uploader with that product selected. A general order begins with the first active product. The editor appears once there are photos. The common size, one copy per photo and configured defaults all contribute to the initial price. Size and required questions without defaults stay visible. More options contains the remaining questions and the product switcher. Customers can expand the thumbnails to adjust individual quantities. A single ready item goes straight to delivery and payment. Multiple items go through the bag for review.

## Partner studios

On the main Pixea site, an approved photographer or administrator opens Galleries from their account. They can choose a studio name, an optional logo, an accent colour and a unique address. The address remains fixed so a rebrand preserves client links. A partner can also use Pixea without a studio. Existing galleries keep their original links and branding.

1. Create a gallery, add the photos, then choose a cover. New galleries start private. The first image is the default cover.
2. Select Share gallery. Copy the client link on its own or personalise the suggested message and choose Copy message with link. The message mentions the current print offer when enabled. Pixea sends nothing on the photographer’s behalf. For example, a studio with the address `bodka` uses `https://bodka.pixea.sk/sk/gallery/<random-token>`. Treat this link like a password. Anyone who receives it can download the originals.
3. Clients see the number of photos and file size up front. Download all gives them every original for free without an account. Hearts mark favourites for printing or a separate download in this tab and gallery revision. Single downloads return the original file. Multiple photos stream as a ZIP named after the gallery. The client can download larger deliveries in parts of up to 4 GB each. Uploads are limited to 500 photos per gallery. Supported images get one reusable, uncropped preview up to 1440 px on the longest side.
4. Clients can print all photos or just their favourites. The gallery shows a sample price for the default size when available. Ordering sends the photos to the existing editor without another upload. The original objects stay in private R2. The studio and gallery IDs follow each line into the order. The studio uses its own guest cart. Sign-in, management and email verification remain on the main host.
5. Stop sharing invalidates the invitation, image and archive links. Sharing again generates a fresh token. Revocation cannot recall files already downloaded or remove photos already added to a client's private bag or order. Disabling a partner's access also blocks their shared links.

### Gallery print discounts

In Users, open a photographer’s account and set Gallery print discount to a whole percentage from 1 to 90. The default of 0 disables the offer. This setting applies to clients of that photographer and is separate from the photographer’s own margin reduction.

No code is needed. The server checks the shared gallery, partner access and original files again when pricing the bag and submitting the order. The discount applies to each eligible product line after customer pricing, rounded to the nearest cent with a minimum line price of one cent. Upload other photos as a separate item. Feedback rewards apply only to lines without a gallery discount. A gallery-only discount leaves the reward available for a future purchase. Delivery and payment fees stay at the regular rate.

Changing the rate or stopping sharing can change the price of items still in a bag. A client must review any changed total before ordering. Completed orders retain their recorded discount.

### Routing and preview

The main domain defaults to `pixea.sk`. Set `PIXEA_STUDIO_DOMAIN` to a different root domain if needed. On a production rollout, route the chosen studio hostnames through proxied DNS and TLS to the same Worker as the main site. Check existing subdomains before adding wildcard routes. Saving a studio creates a database record only. Unknown studios return 404. The studio home page lists no galleries and is reserved for a future storefront.

For local testing, share a link from `localhost` and open it on `bodka.localhost` with the same port. On the shared branch preview, `PIXEA_PREVIEW_GALLERIES=1` lets the generated links retain the Workers preview hostname. A dedicated Workers preview can instead set `PIXEA_STUDIO_PREVIEW=bodka` to exercise a single studio, including branded checkout. Both settings apply only to `workers.dev` hosts and should stay out of production.

## Prices and reporting

Amounts shown at checkout are computed on the server. Formulas use euros and dimensions in millimetres. Use `files.totalPieces` for the sum of individual copy counts on photo products or the set count on composite products. `files.count` counts source files. `files.pieces` is the batch quantity. Example materials can apply per piece, per file, per line or per square metre. An optional size or option filter limits the rule to matching selections.

A total formula continues to work on its own. A margin formula adds to the base cost, which defaults to the matching material estimate. Override the base using the base cost formula. Variables include `materialCost` and, inside the margin formula, `baseCost`. An unpriced product cannot be submitted. Each line in an order retains its choices, quantities, names, prices and estimated materials.

A customer reduction removes a percentage of the positive difference between standard price and known base cost. At a €100 price and €60 cost, 50% reduction charges €80. No reduction applies without a known base. Feedback rewards are disabled until configured. The threshold is evaluated against the final order total including fees when feedback is submitted. The highest available reward for the verified checkout email applies once to product prices after customer pricing. Shipping and payment fees are excluded from redemption.

Staff record actual usage and unit costs separately. Enter a zero unit cost for a confirmed free material. Missing actual costs keep the aggregate margin incomplete. The report uses UTC submission dates and sales after discounts, excluding shipping and collection fees. It includes accepted orders regardless of settlement. It does not measure operating profit.

## Scope of this branch

The migration targets an empty shop. It adds order snapshots and references without rewriting old rows. The staff list identifies older rows without snapshots separately. Historical imports, production cutover, live card acquisition, bank reconciliation, live carrier location search, and final legal copy remain outside this build.

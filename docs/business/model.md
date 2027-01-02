# How Pixea serves customers and photographers

Product direction, 2 January 2027. The gallery terms below are proposals for a pilot. They do not authorize billing, access restrictions or deletion.

## Three ways to order

| Channel | Who places the order | What Pixea provides |
| --- | --- | --- |
| Direct (B2C) | A customer brings their own photos | A way to design and order products such as canvases, magnets and photo panels |
| Professional (B2B) | A photographer, print partner or club orders for a client or project | A single place for originals, product specifications and order instructions |
| Photographer galleries (B2B2C) | A client orders from a photographer’s branded gallery | Private delivery, selection and [ordering from the same originals](https://github.com/pixea/web/issues/100) without another upload |

The gallery model relies on Pixea fulfilling print orders. The contribution from those orders can cover hosting across the whole service, including galleries whose clients only download photos. A photographer can deliver a useful gallery even when nobody buys a print. Keep free delivery usable alongside the shop.

## Proposed gallery terms

- Offer unlimited branded galleries with print sales enabled. Unlimited refers to gallery count. Explain storage and retention when photographers sign up.
- Let photographers choose a retention period from 30 days to one year per gallery.
- Use 100 GB of stored originals on average per business as the fair-use guideline. A short wedding-season spike alone should not block an upload.
- Aim for at most €1 per month in infrastructure costs for a business averaging 100 GB. See the [storage model](../architecture/gallery-storage.md) for what still needs measurement.

## When to contact a photographer

After a full six months of activity history, flag a business for staff review only when **both** conditions hold over the preceding six months.

1. Average storage was **more than 10 GB**.
2. Its galleries generated **no qualifying print orders**.

Exactly 10 GB or one qualifying order means no flag. The 100 GB fair-use guideline is independent. A business averaging 120 GB with an order could warrant a storage discussion while passing the sales review.

Staff can check for seasonal use or problems with the shop, offer help, leave access unchanged or discuss an optional **€2.99 per month including VAT** subscription. The flag itself has no customer-facing effect. Any subscription requires explicit agreement.

## Decisions before rollout

- Choose the fair-use averaging window. A rolling 90 days is one option. Use time-weighted storage and count each original once across shared references and migration copies. Track preview and duplicate bytes separately for cost analysis.
- Define when the review clock starts, which paid orders count, and how refunds, cancellations and attribution work. Defer review when history is incomplete.
- Agree on notice, recovery and what happens if a photographer declines a subscription. Keep gallery expiry separate from order retention.

See [competitor plans and pilot measurements](competition.md) for the evidence behind the offer.

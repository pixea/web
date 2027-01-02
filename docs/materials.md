# Material estimates and pricing

## What the shop can use today

The existing total formula sets each product’s catalogue price. [Agreed customer discounts](customer-prices.md) apply after this calculation. A formula that explicitly uses `materialCost` requires a matching estimate. Without a match, the estimate is unknown and the quote and checkout both stop. A recorded zero is valid. Products whose formulas ignore materials keep their current prices. The migration leaves every catalog price unchanged.

In Products → Materials, enter the units consumed per print or complete set. Each matching row contributes to the estimate. A row can apply to every size and finish or to a specific combination. A general paper row and an option-specific coating row therefore add together. Preview the combinations before saving. One matching row indicates coverage, so staff must check that every required component is present.

Quantities and unit costs in EUR accept four decimal places. Multiply expected units by the physical print or set count, multiply that result by the unit cost and round each material amount to the nearest cent, half up. Sum those cents per item. The formula receives this line cost in EUR. The existing quote engine rounds the final selling price once per line.

## Recording actual usage

The estimate is written off as actual usage once the order moves out of review. Undoing that status change clears it again. Staff only open **Materials** on the order page to correct what differed. The original estimate remains alongside the recorded amount. For a shared material, enter the quantity attributable to each item. For example, split one €4 sheet into 0.6 on the first item and 0.4 on the second. Save each item separately. The recorded costs are €2.40 and €1.60, and both shares remain editable.

## Stock

**Materiál** (`/materials`) lists every material named in an active product. What is left equals the last count plus later deliveries minus what was printed since that count. Until somebody counts a material, its stock is unknown.

- Material counts as used when an item starts printing. An order moved along by hand counts from its next step. Orders that were accepted but not started only reserve material.
- A reported misprint uses the share of the item’s estimate for the spoiled copies. Once staff correct an item’s recorded usage, that amount is final and misprints are not added to it.
- Weekly use comes from the last four weeks, or from the time since the first print when that is shorter, but at least one week.
- A material runs low when it lasts no longer than its delivery time plus three days, or when accepted orders need more than there is. The shopping list suggests enough for four weeks after delivery in whole packages. Pixea never sends an order to a supplier.
- Names and units are the key. Renaming a material in a product starts a new one, so count it again.
- Waste is the material of misprints and of orders cancelled after printing started. The margin report’s waste also includes cancelled orders whose printing never started.

## Margin after materials

Open **Orders → Margin after materials** and choose a product and an inclusive date range. The report uses the supply date in Bratislava. A supply invoice records a sale even if the shop is still waiting for payment. Orders awaiting supply and advance invoices contribute no sales.

Product sales include VAT and reflect discounts. Delivery and payment fees stay separate. A later credit note adjusts the original supply period. For a €6.50 credit split between products (€5) and fees (€1.50), product sales fall by €5. A cash refund against that credit has no further effect. If a legacy credit has no breakdown, the report marks any uncertain amounts **Unallocated**. If the invoice and accepted items differ, open the order to check them.

Margin equals product sales less confirmed material costs. Enter VAT-inclusive costs for a consistent comparison. Pixea uses the recorded cost without converting its VAT basis. A confirmed zero counts. Missing costs keep the margin incomplete until staff record them. **Orders missing actual costs** opens the outstanding list while retaining the full selection totals.

A €50 sale with €20 in recorded materials leaves €30, or 60%. Across multiple pages, Pixea divides the total margin by total sales for the entire selection. A fully credited job keeps its costs and has no percentage. **Material waste** shows confirmed usage on orders cancelled before supply, by cancellation date in Bratislava.

[Sample reports and editable shares](ux/review/08/supply/)

## [#103](https://github.com/pixea/web/issues/103) · Decision pending for separate base cost and markup

All numbers below are synthetic. No separate base or markup policy is active.

| Product and selection | Existing total formula in EUR | Estimated base | Proposed markup | Proposed selling price |
| --- | ---: | ---: | ---: | ---: |
| 100 × 150 mm photo prints, two copies plus three | 5 × 0.60 = 3.00 | 5 × 0.125 = 0.63 | 5 × 0.48 = 2.40 | 3.03 |
| Same photos at 150 × 200 mm | 5 × 0.90 = 4.50 | 5 × 0.25 = 1.25 | 5 × 0.65 = 3.25 | 4.50 |
| Two calendars made from twelve photos | 2 × 10.00 = 20.00 | 2 × (12 × 0.20 + 1.00) = 6.80 | 2 × 6.60 = 13.20 | 20.00 |

The calendar base includes twelve sheets and one binding per set. Adding markup to a material estimate alone can omit labour. For instance, an explicit base of €4 per calendar including assembly would put the same two calendars at €21.20.

The proposed rule would require an explicit choice per product between the existing total formula, estimated material cost plus markup, and an explicit base plus markup. Only the selected rule would apply. Base and markup would each be line amounts in EUR rounded to cents before addition. An unknown required input would block sale without falling back to another rule.

The shop still needs to choose whether to introduce that rule, which costs belong in the base, and how to apply quantity discounts.

# Margin after materials · #93

Staff see product sales in the Bratislava supply period, including VAT and after discounts. Only supply invoices create sales. Subsequent credits follow the original supply, with delivery and payment adjustments outside product sales. A recorded zero is valid. Missing actual costs keep the margin open.

These local Chromium captures use synthetic orders.

| Check | English | Slovak |
| --- | --- | --- |
| Supply totals on desktop | [1,280 px](en-sales-1280.png) | [1,280 px](sk-sales-1280.png) |
| The same selection on mobile | [390 px](en-sales-390.png) | [390 px](sk-sales-390.png) |
| Narrow screen in dark mode | [320 px](en-dark-320.png) | [320 px](sk-dark-320.png) |
| Photo prints only | [€30 margin](en-print-1280.png) | [60%](sk-print-390.png) |
| Recorded waste | [Cancelled orders](en-waste-1280.png) | [Separate costs](sk-waste-390.png) |
| Older credit with no allocation | [Incomplete](en-legacy-1280.png) | [Incomplete](sk-legacy-390.png) |
| Missing usage | [Order link](missing-costs-1280.png) | [Order link](missing-costs-sk-390.png) |

The two supplies total €105 in product sales after discounts. A €6.50 credit includes €5 on fine art prints and €1.50 on fees. The report therefore shows €100 in sales, €39 in confirmed materials and €61 in margin, or 61%. A cancelled job has €3.50 in confirmed usage and remains separate. An advance without a supply contributes nothing.

Older corrections without a product or fee breakdown remain unallocated wherever the answer would require a guess. A full reversal leaves the cost in place with zero sales and no percentage. Orders without a supply invoice have no recorded supply date. Waste uses the cancellation date and actual usage on orders cancelled before supply.

## Shared usage · #92

Staff saved a €4 sheet as 0.6 on a print and 0.4 on a panel, then reloaded the order. The editable shares persisted at €2.40 and €1.60. [Desktop](usage-shares-section-1280.png) · [Mobile](usage-shares-section-390.png)

The report uses the entered costs without a VAT adjustment. The Slovak browser check uses a Slovak system locale for native date controls and verifies order dates in day, month, year order.

Reproduce with Node 24, a local Worker build and Chromium.

```sh
npm run cf:check
mkdir -p /tmp/margin /tmp/materials
node --test tests/margin.test.mjs
CHROMIUM_PATH=/usr/bin/chromium MARGIN_SHOTS=/tmp/margin MATERIAL_SHOTS=/tmp/materials node --test browser/materials.mjs
```

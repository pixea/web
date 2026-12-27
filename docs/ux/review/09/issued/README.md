# Billing and documents

These examples use disposable orders and a local Worker. The Slovak journey uses an advance and the English journey uses payment on delivery.

| Step | Slovak mobile, dark | English desktop |
| --- | --- | --- |
| Private billing | [Locker](sk-private.png) | [Locker](en-private.png) |
| Business billing | [Separate address](sk-company.png) | [Separate address](en-company.png) |
| Agreement | [PDF and paper](sk-agreement.png) | [PDF and paper](en-agreement.png) |
| Seller details | [Register](sk-seller.png) | [Register](en-seller.png) |
| Print at packing | [Staff copy](sk-print.png) | [Staff copy](en-print.png) |
| Staff confirmation | [After the advance](sk-supply.png) | [Before collection](en-supply.png) |
| Staff correction | [Reduced price](sk-correction.png) | [Reduced price](en-correction.png) |
| Customer history | [Archived photos](sk-documents.png) | [Archived photos](en-documents.png) |
| Downloaded invoice | [Prepaid order](sk-download.pdf) | [Payment on delivery](en-download.pdf) |

The separate €30 example applies a €12 advance, then reduces the original price by €4. The example uses a single VAT rate and a merchandise discount.

| Document | Slovak | English |
| --- | --- | --- |
| Advance | [PDF](advance-sk.pdf) | [PDF](advance-en.pdf) |
| Supply | [PDF](supply-sk.pdf) | [PDF](supply-en.pdf) |
| Correction | [PDF](correction-sk.pdf) | [PDF](correction-en.pdf) |

[Long advance](long-advance.pdf) · [Long supply invoice](long-supply.pdf) · [Previous renderer reference](../../../../../tests/accounting/invoice-v1.pdf)

After `npm run cf:check`, run `node --test tests/invoices.test.mjs` and `INVOICE_SHOTS=/tmp/pixea-invoices node --test browser/invoices.mjs` to check the ledger and capture the order journeys.

![Sample invoice for a partially prepaid order](supply-sk.png)

![English invoice for a partially prepaid order](supply-en.png)

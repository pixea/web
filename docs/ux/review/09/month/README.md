# Monthly accounting · #67

Choose **Orders → Accounting** and the month. Check the closing balance and open exceptions, then select **Download ZIP**. Only staff can open this screen or create an export. Keep the download private. The PDFs include billing details. No export goes to an external service.

[Slovak · phone](sk-month.png) · [English · desktop](en-month.png)

## What is in the ZIP

| File | Contents |
| --- | --- |
| suhrn.csv | Month, generation time in UTC, revision, EUR totals and opening and closing balances |
| doklady.csv | Number, order, issue and supply dates, related document and payment, base and VAT after any taxed advance, total before deduction change in balance and available Verteco, Peppol and tax reporting references |
| platby.csv | Transfer, collection or refund with the transaction reference, related credit and original payment where applicable |
| zostatky.csv | Opening balance, net change and closing balance by order |
| na-kontrolu.csv | Unresolved bank entries with reference, date, reason, currency and amount |
| PDF/ | Issued advances, final invoices and credit notes for the period |

Amounts in the semicolon-delimited UTF-8 files use a decimal comma. Import order numbers and variable symbols as text to preserve leading zeroes. The report uses local calendar months in Europe/Bratislava, invoice issue dates and payment booking dates. Manual settlements use the date of the staff record.

A payment reduces the amount due. The advance document acknowledges that payment without changing the balance. A supply adds the full sale. Credits reduce it. A refund increases it only after the actual debit has been reconciled. A negative balance is a credit to the customer. Open exceptions stay out of totals.

## Reopening a month

Each distinct set of figures has a saved version. Repeated downloads of unchanged figures use the same CSV data, timestamp and document references. A later posting creates a new version on download. The previous report remains available in **Saved versions**. The browser retrieves each PDF using the existing authenticated invoice route. If a PDF fails to load or is truncated, the download stops before creating a partial ZIP. Reopen the report and retry.

## Verification

Run the accounting and refund tests, then the invoice journeys against the local Worker. The tests cover the Bratislava month boundary, an advance, a refund, a late settlement, excluded bank entries, concurrent exports, access restrictions, failures during PDF retrieval and a byte comparison of repeated downloads. All examples use disposable orders.

# Accounting fixtures

These tests use invented parties and a temporary D1 table. They cannot issue a real invoice, request payment, initiate a refund or contact Verteco. The JSON is a comparison record only. It has no UBL or Peppol validation.

After the local Worker build, run the following from the repository root. The optional PDF check uses Python 3, ReportLab, pypdf and the system DejaVu Sans fonts.

```sh
ACCOUNTING_OUTPUT=/tmp/pixea-accounting node --test tests/accounting.test.mjs
python3 tests/accounting/pdf.py /tmp/pixea-accounting/business.json \
  /tmp/pixea-accounting/january.json /tmp/pixea-accounting/february.json
```

The tests compare each generated record with the saved [business example](ux/review/09/business.json), [January](ux/review/09/january.json) and [February](ux/review/09/february.json). The script checks the arithmetic, renders each example twice and verifies the extracted text, page count and file bytes. Omit both monthly files to render just the sample invoice. The layouts fit these examples only.

[Sample invoice](ux/review/09/business.png) · [Two-month reconciliation](ux/review/09/reconciliation.png)

## Follow the example

- The €12 advance arrives as BANK-7. TEST-000001 acknowledges it. The €30 supply invoice TEST-000002 shows both references and an €18 balance. January closes at €18.
- February opens at €18. BANK-8 settles the invoice. Credit TEST-000003 adjusts that invoice by −€4. Refund RETURN-9 references both the credit and BANK-8. February closes at zero.

The TEST series is disposable. The same source event returns the saved number. A changed record or series on retry fails. A correction must refer to an existing document for the same seller, buyer and order.

## How to read the export

All amounts are EUR cents. The fixtures supply the net unit price, line discount, VAT amount and tax label explicitly. The calculations assume no VAT rate or statutory rounding rule.

The example groups documents by issue date and movements by transaction date. An invoice increases the order balance. Corrections change it by their signed amount, matched transfers and carrier collections reduce it, and recorded refunds increase it. Unmatched movements are listed separately. A pro forma and an advance document have zero balance effect. The bank receipt reduces the balance once. The supply invoice shows the advance applied and the remaining amount. The monthly calculation uses the full supply amount so that it does not deduct the advance twice.

Each applied payment records the transaction, amount and optional advance number. A later receipt can identify the document it settles. A matched refund in these fixtures needs a credit and the receipt it reverses. The receipt must have funded the original document. The checks cap allocations against the receipt and credit and keep orders with activity visible even if the opening and closing balances are both zero. The export excludes contact details and photo data.

The optional fifth argument to `month` is an inclusive UTC cutoff. It defaults to generation time. The example uses `recordedAt` to decide which entries were known by that cutoff, even when their business dates fall earlier. A January payment recorded one millisecond after close appears only when the cutoff moves forward. Generation time and cutoff are returned separately so unchanged reports have identical bytes. Reproducing a close requires intact source history. There is no permanent archive or staff download here.

## Rehearse a retry

The in-memory test keeps the same seller, document number and comparison record on a retry. A timeout stays pending. Only a confirmed rejection permits a new attempt. A stale result cannot replace the latest attempt, and a synthetic acceptance receipt leaves the payment balance alone. Private purchases and pro formas are skipped. The remaining cases still require eligibility review. All state disappears when the test ends. This exercise defines no provider contract.

## Decisions before implementation

- **Accountant.** Confirm the legal seller and VAT registration, required customer data, document types, dates, rates, computation and rounding, supply and advance treatment, correction rules, numbering and rollover, retention, archive permissions and customer delivery. Agree the monthly cutoff, date basis, column mapping, file format, PDF bundle and handling of late postings, partial matches and refunds.
- **Structured delivery.** Confirm the seller’s Verteco registration and recipient identifiers. Establish which transactions require delivery by customer category, transaction, date and exception. Review business and public buyers, advances and corrections individually. The fixtures exclude private purchases and pro formas from the proposed route.
- **Provider testing.** Obtain the supported UBL and Peppol BIS Billing profiles and validation rules, sandbox credentials, API contract, stable retry key and status lookup. Rehearse validation failures, rejects, ambiguous timeouts and repeated requests. Reconcile status before a resend. Keep provider receipts, reporting evidence and settlement records separate. Confirm whether the accountant or existing software handles incoming documents and reporting.

Use the [Verteco developer documentation](https://peppol.verteco.digital/en/docs/developers) and the [Slovak VAT legislation](https://static.slov-lex.sk/static/SK/ZZ/2004/222/20270101.print.html) referenced in #65 for that review.

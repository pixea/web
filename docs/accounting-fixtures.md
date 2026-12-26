# Accounting fixtures

These tests use invented parties and a temporary D1 table. They cannot issue a real invoice, request payment, initiate a refund or contact Verteco. The JSON is a comparison record only. It has no UBL or Peppol validation.

After the local Worker build, run the following from the repository root. The optional PDF check uses Python 3, ReportLab, pypdf and the system DejaVu Sans fonts.

```sh
ACCOUNTING_OUTPUT=/tmp/pixea-accounting node --test tests/accounting.test.mjs
python3 tests/accounting/pdf.py /tmp/pixea-accounting/business.json
```

The test writes a business document and two monthly JSON exports. The PDF check renders the business record twice and verifies the extracted text and repeatability. It supports the one-page example only. Identifiers beginning with TEST belong to a disposable series. The same source event returns the saved number. A conflicting retry fails, and a correction must refer to the original seller, buyer and order.

## How to read the export

All amounts are EUR cents. The fixtures supply the net unit price, line discount, VAT amount and tax label explicitly. The calculations assume no VAT rate or statutory rounding rule.

The example uses issue dates for documents and recorded dates for movements. An invoice increases the order balance. Corrections change it by their signed amount, matched transfers and carrier collections reduce it, and recorded refunds increase it. Unmatched movements are listed separately. A pro forma and an advance document have zero balance effect. The bank receipt reduces the balance once. The supply invoice shows the advance applied and the remaining amount. The monthly calculation uses the full supply amount so that it does not deduct the advance twice.

The export contains references and totals. Contact details and photo data are excluded. The generator returns the generation time separately so that unchanged period data produces identical file bytes. A production archive would also need immutable versions and an audit trail for entries posted after a period closes.

## Decisions before implementation

- **Accountant.** Confirm the legal seller and VAT registration, required customer data, document types, dates, rates, computation and rounding, supply and advance treatment, correction rules, numbering and rollover, retention, archive permissions and customer delivery. Agree the monthly cutoff, date basis, column mapping, file format, PDF bundle and handling of late postings, partial matches and refunds.
- **Structured delivery.** Confirm the seller’s Verteco registration and recipient identifiers. Establish which transactions require delivery by customer category, transaction, date and exception. Review business and public buyers, advances and corrections individually. The fixtures exclude private purchases and pro formas from the proposed route.
- **Provider testing.** Obtain the supported UBL and Peppol BIS Billing profiles and validation rules, sandbox credentials, API contract, stable retry key and status lookup. Rehearse validation failures, rejects, ambiguous timeouts and repeated requests. Reconcile status before a resend. Keep provider receipts, reporting evidence and settlement records separate. Confirm whether the accountant or existing software handles incoming documents and reporting.

Use the [Verteco developer documentation](https://peppol.verteco.digital/en/docs/developers) and the [Slovak VAT legislation](https://static.slov-lex.sk/static/SK/ZZ/2004/222/20270101.print.html) referenced in #65 for that review.

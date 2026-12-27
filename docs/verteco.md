# Outgoing eFaktúra

D.MEDIA, s.r.o. is the Slovak VAT-registered seller. The owner selected Verteco on the Financial Administration portal. The accountant and Verteco handle incoming invoices. Pixea sends only its own issued documents. Keep the accounting import separate from any automatic numbering, sending or tax reporting there.

## Which orders qualify

| Order | Action |
| --- | --- |
| Ordinary private purchase | The existing PDF and paper workflow continues. |
| Payment request before receipt of money | Use the order reference. This creates no invoice or Peppol message. |
| Slovak business or public-sector buyer with IČO, DIČ and a domestic taxable purchase | From 1 January 2027 in Bratislava, a member of staff issues the advance, supply or correction through Verteco. |
| Foreign address, other VAT treatment, missing identifiers, special government purchase references, statutory exceptions or uncertain transition date | Refer to accounting before issuance. Keep the original documents. |

Use the buyer's own DIČ for the Peppol endpoint, including when a group shares a VAT ID. The order number is the standard buyer reference. Where a public authority requires a separate procurement reference or another profile, arrange that separately with accounting.

## Setup

Verify the registration for `0245:2020015547` with Verteco. Create a **Send documents only** token scoped to D.MEDIA. The production Worker reads three optional runtime secrets. Set `PIXEA_VERTECO_CLIENT_ID` to the token UUID and `PIXEA_VERTECO_CLIENT_SECRET` to the token value. Keep `PIXEA_VERTECO_MODE` unset until approved for sending. It must equal `send` alongside `PIXEA_INVOICES=1` to activate this route. Never set these in branch previews or build variables. Missing configuration leaves the mandatory route on hold.

## Issuance

Open **Documents** in the staff order. Check the company, amounts and date. Choose **Issue and send via Verteco**. A confirmed transfer before supply qualifies for an advance. Staff confirm the actual supply date, and enter a reason and line amounts for a reduction. Submit on the actual issue date. Check statutory deadlines and transitional exceptions with accounting.

Pixea uses the accepted order and payment evidence for both formats. It checks the seller and recipient registrations and supported document type in Peppol, then asks Verteco to validate the UBL. A failed check consumes no number. A concurrent issue, changed order or midnight during validation requires a fresh calculation. The invoice, private order notice and exact XML enter D1 together. A single claim allows the send. The document UUID is the stable idempotency key.

- A tax document for received payment uses 388. The XML describes the items and quantities covered by the advance.
- A supply uses 380. A taxed advance appears on a negative line with a type 130 reference to the advance document. The amount due deducts it once. Each line uses the accepted, discounted charge and quantity. Net line values reconcile to the rounded VAT total.
- A reduction uses 381 with positive credit amounts, individual affected lines, and the original invoice number and date.

## Delivery review

**In transit** means the provider accepted the request. **Delivered** requires a matching document and delivery timestamp. Expand **Tax report** for handover time, delivery time, reporting status and provider reference. The Financial Administration can respond after the report was handed over, even if delivery to the buyer failed. Pixea checks for the C5 response separately from delivery and payment. Review any reservations or rejections in Verteco.

Use **Check delivery** after a connection problem. The hourly job also checks outstanding submissions. If the provider reference is missing, Pixea looks up the invoice number and checks both parties, document type and the exact XML checksum. Only a confirmed absence allows a same-day staff retry. Pixea checks again before reusing the original XML and key. For a failed submission, inconsistent evidence or a missed day, review the provider record before any further action. Never create a replacement under a new number to resolve an uncertain handoff. **Resend email** sends only the private order link.

## Local verification

Run `npm run cf:check`, `node --test tests/verteco.test.mjs` and `node --test browser/verteco.mjs`. The latter runs a local Worker with a January 2027 clock and a synthetic provider. No credentials or external recipient are needed.

For independent verification, set `PIXEA_UBL_FIXTURES` to an existing empty directory and run `node tests/accounting/structured.mjs`. Check the three generated XML documents against the corresponding [UBL 2.1 XSD](https://docs.oasis-open.org/ubl/os-UBL-2.1/xsd/maindoc/) and the [EN 16931 and Peppol BIS Billing Schematron files](https://docs.peppol.eu/poacc/billing/3.0/). The local tests cover discovery, validation, rejection, lost acknowledgements, stale or mismatched evidence, retry identity and private orders. Confirm provider-side behavior in an approved test environment before activating live delivery.

## References

[VAT Act §85o](https://static.slov-lex.sk/static/SK/ZZ/2004/222/20270101.html#paragraf-85o) · [Financial Administration guidance](https://www.financnasprava.sk/sk/pre-media/novinky/archiv-noviniek/detail-novinky/_novela-dph-efak-ts) · [Verteco SAPI-SK and Slovak conventions](https://peppol.verteco.digital/en/docs/developers)

# Pixea invoices

The production Worker reads `PIXEA_INVOICES=1` at runtime. Preview ignores this switch. Only checkout after activation creates the trusted `PX-SK-1` marker on an accepted order. Old orders keep their existing receipt. The local browser test uses a disposable database, a mail sink and watermarked PDFs.

## Order workflow

1. Checkout asks for a name and billing address. Courier delivery reuses the address unless the buyer chooses another one. Locker delivery asks for the billing address. Business identifiers appear only for business purchases.
2. Confirmation links to the order. The payment request uses the original transfer reference and PAY by square. It does not consume an invoice number or record a payment.
3. A confirmed transfer before supply issues a payment invoice. An hourly job retries outstanding payments. For payment on delivery, record the carrier settlement separately.
4. In the staff order, open **Documents → Confirm supply**, enter the actual supply date and select **Issue invoice**. The supply invoice deducts any advance. Its balance reflects payments at issue.
5. For a reduction, select **Reduce invoice total**, enter the new VAT-inclusive total and choose where the difference applies. Pixea suggests a single eligible product. Use **Adjust** to include delivery or a payment fee. For multiple products, enter the credit against each affected line. The amounts must add up and stay within the remaining charge on each line. Enter the reason shown on the credit note. Issuing the correction leaves the original and the payment untouched. Refunds require a separate decision. A corrected unpaid order loses the original QR code and requires manual payment review.
6. The checkout address receives a link to the order. A verified owner or staff member can download the PDF even after the photos expire. **Resend** queues the same document. Check the existing outbox before retrying a failed delivery.

## Ledger

The issuer is D.MEDIA, s.r.o. Domestic photo printing, delivery and collection fees include 23% VAT. The taxable amount uses the accepted line totals after discounts. VAT rounds once per rate, in cents. A correction uses the change in rounded VAT so repeated reductions reconcile. Unsupported products and addresses requiring other treatment stay with staff for review.

Series restart at 000001 on January 1 in Europe/Bratislava. `PX-Z` records advances, `PX-F` records supply and `PX-D` records reductions. D1 allocates the next number per seller, series and year inside the insert. The same transaction queues the notice. Retries reuse the original event. Keep issued records, linked originals and the versioned fonts and logo intact. PDF rendering reads the saved data. Never modify an issued snapshot, reuse a number or delete records to undo issuance.

Business records carry a structured-delivery review flag. Check the applicable eFaktúra obligation separately. This workflow does not send anything to a structured-delivery provider. Photo expiry does not remove accounting records. Confirm any accounting retention or export procedure before deleting data.

## Operations

Apply migration `0012_private_invoices` after `0011_support_inbox`. Before activation verify seller details, delivery fees, production mail origin and the transaction alerts. Pause new issuance by removing the production switch. Issued documents remain downloadable. Review pending payments before resuming because reconciliation will catch up eligible advances. Check any failed sends through the order outbox. Invoice logs contain counts and no buyer details.

[Illustrated review](ux/review/09/issued/README.md)

## Delivery and archive controls

The standard checkout agreement records the time, the hash of the terms and privacy notice, and `pdf-and-paper-v1`. The invoice snapshot copies that agreement. Send the private order link by email. At packing, use **Open to print** on the supply invoice and include the paper copy with the shipment. Use the actual supply date. Where packing precedes the legal supply event, confirm timing with accounting before issuing.

For a domestic business purchase with an issue date from 1 January 2027 in Bratislava, route advances, supplies and corrections to staff for structured delivery. The PDF workflow cannot complete those cases. Keep earlier documents available. Confirm applicability, exceptions and any transitional cases with accounting before connecting the structured provider.

Version 2 records a minimum retention date of 31 December ten years after the issue year. No expiry job deletes invoices. Preserve original data and renderers across release changes. The v1 and v2 examples in `tests/accounting` must continue rendering byte for byte. Version 3 corrections record positive credits in cents per accepted item and separately for delivery and payment fees. Their PDF lists the signed changes. If an earlier credit lacks that breakdown, refer further corrections to accounting. The linked invoice, acceptance, price breakdown, issuer, dates, number, order reference and payment evidence are part of the audit trail.

The company still needs an independent archive with access controls, protected backups, periodic restore and readability tests and documented responsibility for closing periods. D1 alone does not provide an independent archive. Database write safeguards and exact-file storage need a separate rollout. Never remove originals if a correction, dispute or applicable statutory duty requires longer retention.

## Sources reviewed

- [Official company register entry](https://www.orsr.sk/vypis.asp?ID=11006&SID=8&P=0) and [Commercial Code §3a](https://static.slov-lex.sk/static/SK/ZZ/1991/513/20261217.html#paragraf-3a) for seller and registration details.
- [VAT Act §§71–76](https://static.slov-lex.sk/static/SK/ZZ/2004/222/20261219.html#paragraf-71) for invoice form, recipient consent, particulars and retention.
- [VAT Act §85o from January 2027](https://static.slov-lex.sk/static/SK/ZZ/2004/222/20270101.html#paragraf-85o) for transitional structured delivery.

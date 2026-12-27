# Reviewing a bank transfer

[Internal note](review.png) · [Note history](note-1280.png) · [Close with a reason](close.png) · [Closed review](closed.png)

A note records the staff account and time. The transfer stays in Needs attention. Closing requires its own reason. Both actions check the previous version, so a second tab cannot silently discard a new note. Payment and invoice events stay untouched.

The captures use a synthetic transfer, a local Worker and disposable sessions. Run `BANK_SHOTS=/tmp/review node --test browser/bank.mjs` after the Worker dry run.

## A transfer without a payment reference

For a payment the customer has identified, enter the order number. A matching open transfer order shows its email and amount. Linking takes one action and the note is optional. Saving a standalone note keeps the case open.

[Slovak · mobile](sk-link.png) · [English · dark](en-link.png) · [Completed match](en-linked.png)

These are local browser captures with a disposable order. The journey checks a missing order, an exact match, an optional note, clearing stale details and submission. Pressing Enter in either field leaves the order unpaid. The database test checks stale or concurrent updates, duplicate settlement, incompatible amounts, currencies and movement types.

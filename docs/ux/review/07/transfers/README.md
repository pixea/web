# A transfer without a payment reference

For a payment the customer has identified, enter the order number. A matching open transfer order shows its email and amount. Linking takes one action and the note is optional. Saving a standalone note keeps the case open.

[Slovak · mobile](sk-link.png) · [English · dark](en-link.png) · [Completed match](en-linked.png)

These are local browser captures with a disposable order. The journey checks a missing order, an exact match, an optional note, clearing stale details and submission. Pressing Enter in either field leaves the order unpaid. The database test checks stale or concurrent updates, duplicate settlement, incompatible amounts, currencies and movement types.

# Bank transfer · #64, #66, #80 and #86

[Desktop](en-bank.png) · [Phone before confirmation](sk-bank-dark.png) · [Phone after confirmation](sk-bank-paid.png)

All payment data is synthetic. Never pay a sample QR code.

The customer can copy the amount, beneficiary, IBAN and reference individually. The mobile page puts them before the QR. On payment or cancellation, an open receipt removes the payment request. A paid order can still be waiting for print review.

Run `node --test browser/bank.mjs browser/checkout.mjs` after the Worker build. The local test disconnects two tabs, imports the same booked payment three times and reconnects. Both receipts update, the bank record has one accounting event and the order remains at its original stage. Separate tests decode the rendered QR, exercise manual settlement and check clipboard fallback.

No live Fio access, card checkout or transfer discount is enabled.

# Reviewing a bank transfer

[Internal note](review.png) · [Note history](note-1280.png) · [Close with a reason](close.png) · [Closed review](closed.png)

A note records the staff account and time. The transfer stays in Needs attention. Closing requires its own reason. Both actions check the previous version, so a second tab cannot silently discard a new note. Payment and invoice events stay untouched.

The captures use a synthetic transfer, a local Worker and disposable sessions. Run `BANK_SHOTS=/tmp/review node --test browser/bank.mjs` after the Worker dry run.

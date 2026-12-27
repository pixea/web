# Refund after a credit note

The Slovak staff view uses a synthetic €1 correction, a disposable order and a local Fio simulator. The browser test in `browser/invoices.mjs` checks that entering the details and reopening the saved draft send nothing. The explicit upload action creates one unsigned instruction. Reloading hides the action.

[Enter a verified recipient](sk-refund.png) · [Review the amount and account](sk-refund-confirm.png) · [Await a signature in Fio](sk-refund-pending.png)

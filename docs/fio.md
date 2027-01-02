# Fio transfer checks

Only the production scheduled Worker reads [Fio statements](https://www.fio.sk/docs/cz/API_Bankovnictvi.pdf). Preview builds and local tests use no bank credentials. Keep the token out of build variables, URLs in logs, traces and diagnostics. The bank requires its token in the request path.

Use production runtime secrets `PIXEA_IBAN`, `PIXEA_BENEFICIARY` and `PIXEA_FIO_TOKEN`. The first poll verifies the configured Slovak Fio account against the returned EUR statement. It drops statement contents without recording any transactions. Confirm a fresh `fio:verified` timestamp in `bankSync`. Without a valid token, no bank request is made. Read-only permission suffices for statement checks.

Set `PIXEA_FIO_MODE` to `match` for automatic matching. Remove this setting to suspend imports. An open transfer order triggers a check every minute. Without one, the interval is one hour. Repeated and late events use the same unique movement ID. The polling interval respects the shared token's request limit.

A complete read updates the `fio:complete` timestamp. Recovery starts on the day before the last completed read, in Bratislava time. The bank cursor is untouched. Review an interruption longer than the supported 88-day window or a batch exceeding 270 relevant movements with the bank before resuming. No partial read moves the completion timestamp forward.

Staff see exceptions in **Orders → Problems**. A matching variable symbol, destination account, currency and exact amount are required. The order must be open for transfer, unpaid and unchanged. Fio supplies a booking day for some movements. Orders dated after that day are excluded. Duplicate candidates stay in review. A payment with a Pixea mention but no matching reference also needs review. Other company transactions, sender data, messages and account balances are discarded. No amount-only matching.

The synthetic checks in `tests/fio.test.mjs` exercise the Worker cron, overlap, currency and account mismatch, missed windows, duplicate candidates, unrelated transactions, partial amounts, reversals and idempotent settlement. Never pay a test QR or upload a sample payment to Fio.

The scheduled Worker records its latest outcome in `bankSync` under `fio:status`. Its timestamp tracks changes of state. Use `fio:complete` for the latest successful import time. Neither marker contains statement data.

## Refunds against issued credits

Use the same production token for statements and unsigned payment imports. The token must have import permission for the latter. Keep approval in the Fio banking app. No local or preview validation needs a bank token.

After a paid order has a final invoice and a correction, open the credit on the staff order. The amount is limited to the credit and available excess payment, including prior drafts. Independently verify the account holder and SEPA IBAN with the customer, especially if the destination has changed. Check the [saved draft](ux/review/09/refunds/README.md) before sending it to Fio for signature. A saved, unsubmitted draft can be discarded.

The server checks the order, credit, staff access, production settings, unallocated balance and a completed statement read in the last two hours before import. An ambiguous response or interrupted submission requires inspection in Fio. Never submit the payment again without reconciliation. A pending instruction still needs authorization. A booked EUR debit must match the order, credit number, amount and recipient account to show a completed refund. A mismatched or duplicate movement stays in review.

Run `node --test tests/refunds.test.mjs tests/fio.test.mjs` and the invoice browser journeys against the local build. They use synthetic payments, including unavailable and interrupted bank responses.

## Sender and reading on demand

Pixea stores the sender's name (Fio column 10, up to 140 characters) with each movement imported since version 0.20.0. Earlier movements have none. The name only helps staff: when several unpaid orders have the same amount, the one whose customer has the same first name and surname is suggested. Staff still confirm the match.

**Read new movements** in Platby starts the regular check early. It keeps the bank's limit of one request every 30 seconds.

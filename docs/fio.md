# Fio transfer checks

Only the production scheduled Worker reads [Fio statements](https://www.fio.sk/docs/cz/API_Bankovnictvi.pdf). Preview builds and local tests use no bank credentials. Keep the token out of build variables, URLs in logs, traces and diagnostics. The bank requires its token in the request path.

Use production runtime secrets `PIXEA_IBAN`, `PIXEA_BENEFICIARY` and `PIXEA_FIO_TOKEN`. The first poll verifies the configured Slovak Fio account against the returned EUR statement. It drops statement contents without recording any transactions. Confirm a fresh `fio:verified` timestamp in `bankSync`. Without a valid token, no bank request is made. Read-only permission suffices for statement checks.

Set `PIXEA_FIO_MODE` to `match` for automatic matching. Remove this setting to suspend imports. An open transfer order triggers a check every minute. Without one, the interval is one hour. Repeated and late events use the same unique movement ID. The polling interval respects the shared token's request limit. This Worker does not submit payment instructions.

A complete read updates the `fio:complete` timestamp. Recovery starts on the day before the last completed read, in Bratislava time. The bank cursor is untouched. Review an interruption longer than the supported 88-day window or a batch exceeding 270 relevant movements with the bank before resuming. No partial read moves the completion timestamp forward.

Staff see exceptions in **Orders → Needs attention**. A matching variable symbol, destination account, currency and exact amount are required. The order must be open for transfer, unpaid and unchanged. Fio supplies a booking day for some movements. Orders dated after that day are excluded. Duplicate candidates stay in review. A payment with a Pixea mention but no matching reference also needs review. Other company transactions, sender data, messages and account balances are discarded. No amount-only matching.

The synthetic checks in `tests/fio.test.mjs` exercise the Worker cron, overlap, currency and account mismatch, missed windows, duplicate candidates, unrelated transactions, partial amounts, reversals and idempotent settlement. Never pay a test QR or upload a sample payment to Fio.

The scheduled Worker records its latest outcome in `bankSync` under `fio:status`. Its timestamp tracks changes of state. Use `fio:complete` for the latest successful import time. Neither marker contains statement data.

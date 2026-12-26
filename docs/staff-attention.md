# Needs attention

Open **Orders → Needs attention** with an administrator account. The page groups waiting reasons by order, with the oldest outstanding reason first. Unlinked transfers each get a separate row. Filters operate on individual reasons. Resolving a reason at its source leaves other reasons intact.

The page never sends mail, restarts a job or changes a balance. Use the linked order to review the item and, when appropriate, retry delivery.

## Active checks

- **Mail** shows failed delivery attempts and expired two-minute delivery leases. Waiting time starts at the last attempt on the oldest outstanding message for that order and recipient type. A queued message that has never been tried is excluded.
- **Waiting limits** are off until configured. Set `PIXEA_ATTENTION_HOURS` in the Worker environment to a JSON object of positive hours. For example, the synthetic test uses `{"new":6,"processed":24}`. Other supported keys are `prepared` and `delivery`. Omit a stage to leave it off. Confirm actual limits with staff.
- New orders use submission time. Later stages use the last recorded order update. A payment or note may reset this clock. Exact stage entry times would require a transition history.

A check that cannot return an answer is listed as unavailable. Only available checks contribute to the empty state. A source adapter returns a list of unresolved entries, an empty list when clear, or `undefined` when unavailable. The UI accepts local links to the corresponding order, invoice or transfer. The unconnected sources in the synthetic tests do not generate live incidents.

After building with `npm run cf:check`, run `node --test tests/attention.test.mjs` and `CHROMIUM_PATH=/usr/bin/chromium node --test browser/attention.mjs`. Set `STAFF_SHOTS` for screenshots. The Chromium scenario uses isolated local storage with 1,500 historical orders, waiting jobs and failed delivery attempts.

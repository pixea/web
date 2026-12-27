# Needs attention

Open **Orders → Needs attention** with an administrator account. The page groups waiting reasons by order, with the oldest outstanding reason first. Unlinked transfers each get a separate row. Filters operate on individual reasons. Resolving a reason at its source leaves other reasons intact.

The page never sends mail, restarts a job or changes a balance. Use the linked order to review the item and, when appropriate, retry delivery.

[Slovak phone](ux/review/06/attention-390.png) · [Narrow phone in dark mode](ux/review/06/attention-dark-320.png) · [English desktop](ux/review/06/attention-1280.png)

## Active checks

- **Mail** shows failed delivery attempts and expired two-minute delivery leases. Waiting time starts at the last attempt on the oldest outstanding message for that order and recipient type. A queued message that has never been tried is excluded.
- **Waiting limits** flag new orders after six business hours and orders in production after 24 business hours. Prepared and dispatched orders have no deadline.
- The dashboard counts Monday to Friday, 08:00–16:00 in Bratislava. The same schedule applies to cutoffs, elapsed times and age filters. Nights, weekends and [Slovak days of rest](https://static.slov-lex.sk/static/SK/ZZ/1993/241/20261029.html) do not count. In 2026 only, 8 May and 15 September count as working days when they fall on a weekday. A new job at 14:00 on a normal Friday reaches six hours on Monday at noon. Customer messages and delivery failures appear as soon as the underlying check reports them.
- The review clock starts at submission. The production clock starts when staff move the order into production. Later notes and payments leave that time intact. For older jobs missing a timestamp on their first status message, Pixea uses the last recorded update.
- To override these limits, set `PIXEA_ATTENTION_HOURS` to a JSON object of positive business hours. The keys are `new`, `processed`, `prepared` and `delivery`. An override replaces the full schedule. Omit a stage to leave it off or use an empty string to disable all waiting limits.

A check that cannot return an answer is listed as unavailable. Only available checks contribute to the empty state. A source adapter returns a list of unresolved entries, an empty list when clear, or `undefined` when unavailable. The UI accepts local links to the corresponding order, invoice or transfer. The unconnected sources in the synthetic tests do not generate live incidents.

After building with `npm run cf:check`, run `node --test tests/attention.test.mjs` and `CHROMIUM_PATH=/usr/bin/chromium node --test browser/attention.mjs`. Set `STAFF_SHOTS` for screenshots. The Chromium scenario uses isolated local storage with 1,500 historical orders, waiting jobs and failed delivery attempts.

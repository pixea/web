# Problems

Administrators land on the dashboard after signing in. The administration has its own side panel in place of the shop’s header. On a phone, the main sections sit in a bar at the bottom and the rest is in the menu. **Back to pixea.sk** returns to the shop. The numbers in the panel, the order list and this page refresh on their own.

Open **Problems** from the panel. The page groups waiting reasons by order, with the oldest outstanding reason first. Unlinked transfers each get a separate row. Filters operate on individual reasons. Resolving a reason at its source leaves other reasons intact.

The page never sends mail, restarts a job or changes a balance. Use the linked order to review the item and, when appropriate, retry delivery.

[Slovak phone](ux/review/09/attention/attention-390.png) · [Narrow phone in dark mode](ux/review/09/attention/attention-320.png) · [English desktop](ux/review/09/attention/attention-1280.png) · [Tax filter](ux/review/09/attention/tax-filter.png)

**Put off until tomorrow** (or the next working day) hides a problem until the shop next opens after today. Put off problems are listed at the bottom of the page and can be brought back. A problem is recognised by its kind, order and the time it started, so something new on the same order shows up right away.

## Active checks

- **Mail** shows failed delivery attempts and expired two-minute delivery leases. Waiting time starts at the last attempt on the oldest outstanding message for that order and recipient type. An order message also appears after five minutes without a first attempt. Every five minutes production picks up at most eight overdue queue heads with no stored provider payload, including interrupted first attempts. Invoices have a separate sender. A message that might already have reached the provider stays with staff for verification.
- **Invoices** shows an unsuccessful recording attempt, unavailable provider or provider validation failure. Open the order’s documents to check the details. Retries preserve the first failure time. Successful issuance clears that reason. Invalid form input and unsupported purchases stay out of this list.
- **Verteco delivery** shows unsent, unconfirmed and failed submissions. Acknowledged submissions appear after six business hours without a delivery receipt. Open the specific invoice to check its status.
- **Tax reports** shows C5 rejections or reservations immediately. A missing response appears after six business hours. An accepted tax report clears that reason even if delivery to the buyer still needs attention.
- **Waiting limits** flag new orders after six business hours and orders in production after 24 business hours. Prepared and dispatched orders have no deadline. Admins change the limits in **Nastavenia**.
- The top of the page says whether the shop is within working hours now and when that changes. Pixea counts Monday to Friday, 08:00–16:00 in Bratislava, until an admin changes the hours or adds days off in **Nastavenia**. The same schedule applies to cutoffs, elapsed times and age filters. Nights, weekends and [Slovak days of rest](https://static.slov-lex.sk/static/SK/ZZ/1993/241/20261029.html) do not count. In 2026 only, 8 May and 15 September count as working days when they fall on a weekday. A new job at 14:00 on a normal Friday reaches six hours on Monday at noon. Customer messages and delivery failures appear as soon as the underlying check reports them.
- The review clock starts at submission. The production clock starts when staff move the order into production. Later notes and payments leave that time intact. For older jobs missing a timestamp on their first status message, Pixea uses the last recorded update.
- Until somebody saves limits in **Nastavenia**, you can override them with `PIXEA_ATTENTION_HOURS`, a JSON object of positive business hours. The keys are `new`, `processed`, `prepared` and `delivery`. An override replaces the full schedule. Omit a stage to leave it off or use an empty string to disable all waiting limits.

## Photo review

**Kontrola** (`/orders/review`) lists new orders, oldest first. An order waiting for a customer's correction leaves the list and returns with the corrected photos once they answer.

`src/shop/photo-review.ts` decides which photos need a person: a missing original, unknown dimensions, less than 200 PPI or at least 15 % cut off without the customer placing the crop. Everything else passes. The check reads dimensions only. It does not recognise faces, blur or colours.

Decisions stay in the browser until the order is finished. Another device starts from the beginning. Marked photos go out as one correction request. Otherwise the order moves to production with the usual five-minute undo.

## Production

**Výroba** (`/orders/production`) lists every item of the orders in production. An item is waiting, being printed or done, kept in `printJob`. Starting it checks that all originals exist and downloads them in one ZIP. If the customer sent corrections, the ZIP holds the corrected photos, and prints started before the correction no longer count.

Finishing the last item moves the order to **Ready for dispatch** with the usual five-minute undo. A spoiled print (`misprint`) keeps the order back until it is printed again. It can also be reported after the order has moved on. Unpaid transfers need an extra click, and an order with an open correction cannot be started.

Material still to be used adds up the estimates of the unfinished items. There is no stock yet, so the page cannot say whether the material will last.

## Dispatch

**Expedícia** (`/orders/dispatch`) shows orders ready to pack, packed ones and those on their way. Packing has four steps. They are ticked off on screen only, and the last one saves `parcel`. A reprint, a correction or another round of production after packing asks for packing again.

Handing over moves an order to **On the way** and can be undone for five minutes. Orders collected in person go straight to **Delivered**. Unpaid transfers are left out of the bulk step and need their own click.

Packeta labels come from `packetsLabelsPdf`, four to an A4 sheet, for packets Pixea registered. DPD parcels are entered at DPD by hand, and staff can type their number in while packing. The email about a sent order includes the number. Pixea doesn't read the state of parcels from either carrier, so staff mark them as delivered.

## Status changes and emails

A new status asks for confirmation. Its email waits five minutes, so staff can undo the change or send the email right away. The email leaves on time while the order is open in a browser. Otherwise the five-minute mail recovery picks it up. Once the email has left, the change can no longer be undone. Changes made through the staff MCP server send their email immediately.

**Messages → To send** lists every email that has not left yet, with its recipient and the reason it waits. Persistent dev and branch previews never send, so everything there stays in the queue and the page says so.

In the side panel only **Problems** has a red badge. Orders to check, orders in production, orders to send, messages to answer and reviews to decide on show a plain number.

Each verified administrator can switch on **Shop alerts** under My account. They then get a blind copy of every email Pixea sends to `PIXEA_STAFF_EMAIL`, such as new orders and customer messages.

A check that cannot return an answer is listed as unavailable. Only available checks contribute to the empty state. A source adapter returns a list of unresolved entries, an empty list when clear, or `undefined` when unavailable. The UI accepts local links to the corresponding order, invoice or transfer. The unconnected sources in the synthetic tests do not generate live incidents.

After building with `npm run cf:check`, run `CHROMIUM_PATH=/usr/bin/chromium node --test --test-concurrency=1 tests/attention.test.mjs tests/invoice-attention.test.mjs browser/attention.mjs browser/invoice-attention.mjs`. Set `STAFF_SHOTS` or `INVOICE_ATTENTION_SHOTS` for screenshots. The Chromium scenarios use isolated local storage and an intercepted provider, with 1,500 historical orders, waiting jobs, a bank transfer, a returned correction and failed invoices.

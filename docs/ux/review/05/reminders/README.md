# [#70 · Saved cart reminders](https://github.com/pixea/web/issues/70)

The example customer ordered 22 prints of 18 photos in two sizes. The email recaps the paper, sizes and print counts. An unfinished upload gets a shorter message without unconfirmed defaults. Both reminders use the same template, sent once at 24 hours and once at 7 days of inactivity.

| Chromium capture | Slovak | English |
| --- | --- | --- |
| 320 px | [Light](sk-320-light.png) | [Light](en-320-light.png) |
| 375 px | [Dark](sk-375-dark.png) | [Dark](en-375-dark.png) |
| 812 px | [Light](sk-812-light.png) · [Dark](sk-812-dark.png) | [Light](en-812-light.png) · [Dark](en-812-dark.png) |
| 5% offer, phone | [Light](sk-offer-320-light.png) · [Dark](sk-offer-375-dark.png) | [Light](en-offer-320-light.png) · [Dark](en-offer-375-dark.png) |
| 5% offer, desktop | [Light](sk-offer-812-light.png) · [Dark](sk-offer-812-dark.png) | [Light](en-offer-812-light.png) · [Dark](en-offer-812-dark.png) |
| Uploaded photos only | [Slovak](sk-unfinished.png) | [English](en-unfinished.png) |
| After clicking the button | [Phone](sk-return.png) | [Desktop](en-return.png) |
| Recovery | [Expired link](sk-expired.png) · [Another cart](sk-other-cart.png) | [Expired link](en-expired.png) · [Another cart](en-other-cart.png) |
| Stop reminders | [Confirm](sk-confirm.png) · [Done](sk-success.png) | [Confirm](en-confirm.png) · [Done](en-success.png) |
| Invalid unsubscribe link | [Get help](sk-broken.png) | [Get help](en-broken.png) |

**Save 5% on prints.** Each reminder can issue a 48-hour offer for eligible photo prints. The email omits the offer when another discount applies or the selections cannot be priced. The test catalog prices 22 prints at €44. The [order review](en-review.png) and [receipt](en-receipt.png) show the €2.20 saving. Payment and shipping fees stay unchanged.

The server checks for competing discounts before sending, when quoting and when accepting the order. The offer follows edits within the same cart. At checkout the server recalculates eligible print prices, checks the time limit and records the source, reason and accepted savings. Consumption, cart clearing and order creation share one D1 transaction.

**Return to the cart.** Each email contains a separate link valid for 48 hours. One click takes a complete selection to Delivery. An unfinished single item reopens in the editor. Signed-out recipients get two hours of cart access without signing into an account. Their profile, previous orders, contact details and saved addresses stay private. Checkout requires the recipient address and consumes the original cart. Any prices on the checkout screenshots come from the local test catalog.

**Protect existing work.** A browser with another guest cart can open the saved order separately and switch back. A different signed-in user cannot take the link. A changed cart, missing original, expired link or reused link offers a recovery path. Plain GET requests leave the link unclaimed. The same browser can retry a lost response within two minutes.

**Stop reminders.** Opening the visible unsubscribe link leaves preferences intact. The confirmation button stops only cart reminders. Mail clients can still use their one-click unsubscribe option.

These screenshots show Chromium rendering synthetic messages. Local Worker tests capture outbound requests in memory.

```sh
npm run cf:check
npm run test:cloudflare
REMINDER_SHOTS=docs/ux/review/05/reminders node --test browser/reminders.mjs
```

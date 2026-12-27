# Saved cart reminders · [#70](https://github.com/pixea/web/issues/70)

After 24 hours and 7 days of inactivity, eligible customers get the same message in their preferred language. The button opens their current cart after verification. A verified customer who is already signed in goes straight to their own cart.

| View | Slovak | English |
| --- | --- | --- |
| 320 px | [Light](sk-320-light.png) | [Light](en-320-light.png) |
| 375 px | [Dark](sk-375-dark.png) | [Dark](en-375-dark.png) |
| 812 px | [Light](sk-812-light.png) · [Dark](sk-812-dark.png) | [Light](en-812-light.png) · [Dark](en-812-dark.png) |
| Stop reminders | [Confirm](sk-confirm.png) · [Done](sk-success.png) | [Confirm](en-confirm.png) · [Done](en-success.png) |
| Invalid link | [Get help](sk-broken.png) | [Get help](en-broken.png) |

Opening the unsubscribe link leaves preferences intact. The confirmation button turns off cart reminders only. Mail clients can still use the one-click unsubscribe header.

These screenshots show Chromium rendering synthetic messages. The local Worker tests capture outbound requests and verify the schedule, eligibility, unsubscribe links and private content. No live mailbox is involved.

```sh
npm run cf:check
npm run test:cloudflare
REMINDER_SHOTS=docs/ux/review/05/reminders node --test browser/reminders.mjs
```

# Google sign-in · #20

Email comes first. The Google button appears below the divider on [mobile](google-sk393.png) and [desktop](google-sk1280.png). The editor also offers a guest return at [320 px](google-sk320.png), [390 px](google-sk390.png) and [1280 px](google-en1280.png).

Google follows the system theme or the customer’s saved choice. Try switching themes after typing an email address. The address and sign-in challenge should stay the same.

| Sign-in | Light | Dark |
| --- | --- | --- |
| Account | [393 px](google-sk393.png) | [393 px](google-sk393-dark.png) · [Keyboard focus](google-sk393-focus.png) |
| Return to a print | [320 px](google-sk320.png) | [320 px](google-sk320-dark.png) |
| English | [Desktop](google-en1280.png) | [Desktop](google-en1280-dark.png) |

- **Email first** — Using Google with an existing Pixea address requires [one confirmation code](sk-google-code.png). Subsequent Google visits open directly.
- **Google first** — The same address already works with an [email code](sk-email-code.png). Compare the same order [after Google](sk-orders-google.png) and [after email on another device](sk-orders-email.png). The test checks the same account ID and a single customer record.

The sign-in screens show the local Worker at a simulated shop origin with Google’s own button and Pixea’s public web client ID. The account screens use synthetic customer data and a local mailbox.

Run `node --test browser/google.mjs browser/identity.mjs` after `npm run cf:check`. The browser tests substitute an isolated issuer, signing keys and Google callback. No customer accounts or inboxes are involved.

For the live check, open [Pixea](https://pixea.sk/sk/auth) while signed out and choose Google with a Gmail or Google Workspace address. Customers and verified administrators can link an existing Pixea account by entering one emailed code. Sign out and choose the same account again. The second visit should open directly with the same role. A customer promoted to administrator keeps their Google link. New accounts always start as customers. Email codes remain available to everyone.

## Order links · #82

- [Confirmation email](order-links/sk-order-email.png) and [the same receipt after a second tap](order-links/sk-reopened.png) show the same order number and total. A verified owner keeps the existing session. A different account cannot use the link.
- Signed-out customers with an old link can use an email code or Google. Compare [Slovak on a phone](order-links/sk-391-light.png), [320 px in dark mode](order-links/sk-320-dark.png), [English on desktop](order-links/en-1280-light.png) and [English in dark mode](order-links/en-393-dark.png).

Run `node --test browser/identity.mjs browser/google.mjs browser/checkout.mjs` after the Worker build. The checkout test checks the default 24-hour lifetime and follows a local email twice. Recovery tests use an isolated mailbox and synthetic Google identities. The screenshots show the official Google button on a simulated shop origin.

## Order history · #83

[Slovak mobile](history-sk.png) · [320 px in dark mode](history-sk-dark.png) · [English desktop](history-en.png) · [Mixed sizes, calendars and older orders](history-mixed.png)

Two guest purchases and a later account purchase appear once each, newest first. The first row combines four landscape and three portrait prints at the same size. The order number stays beside the date. If an older purchase lacks usable print details, its number remains the heading.

History shows “Archived” or “Archivovaná” only after photo access has ended. A future deadline or a hold adds no label. The receipt still explains photo retention.

The examples use local test orders. Run `IDENTITY_SHOTS=/tmp/history node --test browser/identity.mjs` after the Worker build to capture the list. The checkout tests also compare the saved quantity, dimensions and reference to an actual test purchase in both languages.

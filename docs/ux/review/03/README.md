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

For the live check, open [Pixea](https://pixea.sk/sk/auth) while signed out and choose Google with a customer account. Use the email code if the address already has a Pixea account. Sign out and choose the same account again. The second visit should open directly. Staff and addresses outside Gmail or Google Workspace can use email codes.

# Google sign-in · #20

[Slovak account](google-sk1280.png) · [English cart](google-en1280.png) · [390 px](google-sk390.png) · [320 px](google-sk320.png) · [First link](sk-google-code.png)

The sign-in screens show the local Worker at a simulated shop origin with Google’s own button and Pixea’s public web client ID. The code screen uses a synthetic customer and a local mailbox.

Run `node --test browser/google.mjs browser/identity.mjs` after `npm run cf:check`. The browser tests substitute an isolated issuer, signing keys and Google callback. No customer accounts or inboxes are involved.

For the live check, open [Pixea](https://pixea.sk/sk/auth) while signed out and choose Google with a customer account. Use the email code if the address already has a Pixea account. Sign out and choose the same account again. The second visit should open directly. Staff and addresses outside Gmail or Google Workspace can use email codes.

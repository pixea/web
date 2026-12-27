# Returning checkout · #12

| Customer | Delivery |
| --- | --- |
| Saved phone and Slovak address | [Phone](sk-saved.png) · [320 px, dark](sk-saved-dark.png) · [Desktop](sk-desktop.jpg) |
| Editing the address | [Keyboard focus on the street](sk-edit-address.png) |
| Incomplete phone and postcode | [Only these fields need attention](en-partial.png) |
| Guest | [Contact and pickup details](en-details.jpg) |

The Slovak test changes the apartment and phone, switches between courier and pickup, reloads and reviews the order before submitting. The receipt uses the edited details. The account keeps its original phone number.

These screenshots use the local Worker with synthetic customers and prices. After `npm run cf:check`, run `CHECKOUT_SHOTS=/tmp IDENTITY_SHOTS=/tmp node --test browser/checkout.mjs browser/identity.mjs` with the [browser setup](../../../../browser/README.md).

## Interrupted checkout · #46

[Offline](recovery/sk-offline.png) · [No accepted order](recovery/sk-unsent.png) · [Original receipt](recovery/sk-reopened.png) · [Price change](recovery/en-changed.jpg)

After a lost response, Pixea checks the current customer's receipt for the reviewed bag. A connection failure leaves a status check and retries the lookup on reconnect. Only the customer can resubmit. If the order went through, the receipt opens immediately.

The browser tests disconnect a guest and an account holder before and after acceptance. They check the number of submissions and receipt lookups, order ownership, totals, messages and the original payment instructions. Run `node --test browser/checkout.mjs browser/rewards.mjs` to include single-use discount recovery.

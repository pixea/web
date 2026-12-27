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

| Connection | Slovak | English |
| --- | --- | --- |
| Waiting for connection | [Phone](recovery/sk-offline.png) · [Dark, 320 px](recovery/sk-offline-dark.png) | [Desktop](recovery/en-offline.png) · [Dark, 320 px](recovery/en-offline-dark.png) |
| Order never arrived | [Phone](recovery/sk-unsent.png) | [Desktop](recovery/en-unsent.png) |

[Original receipt](recovery/sk-reopened.png) · [Price change](recovery/en-changed.jpg)

Pixea checks for a receipt as soon as the connection returns. The blue dot pulses twice, or stays still with reduced motion enabled. If Pixea finds the order, it opens the original receipt. Otherwise the customer can safely submit again.

The browser tests disconnect a guest and an account holder before and after acceptance. They check the number of submissions and receipt lookups, order ownership, totals, messages and the original payment instructions. Run `node --test browser/checkout.mjs browser/rewards.mjs` to include single-use discount recovery.

## Z-BOX · #51

[Search by town](sk-pickup-search.png) · [Dark mode at 320 px](en-pickup-search.png) · [Selected locker](sk-pickup-selected.png)

Small lists use the native picker. With more than eight locations the customer can search by town, street or postcode. Typing a street name never counts as picking a locker. The server checks its identifier and the current delivery fee at submission. A missing location prompts a new choice.

The current locker stays visible and saved until the customer chooses a replacement. Cancel or Escape returns focus to Edit. Reloading during the search keeps the original locker.

| Screen | Searching for a replacement | After Cancel |
| --- | --- | --- |
| Slovak, 390 px | [Zrušiť](sk-pickup-edit.png) | [Upraviť](sk-pickup-kept.png) |
| English, 320 px, dark | [Cancel](en-pickup-edit.png) | [Edit](en-pickup-kept.png) |

The 23 test locations come from the local Worker fixture. No live carrier service is connected. Run `CHECKOUT_SHOTS=/tmp node --test browser/delivery.mjs browser/checkout.mjs` after the Worker build.

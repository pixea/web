# A customer's first order

When the shop has a product to print, an empty account opens the photo picker. With no available product it goes straight to the contact page. A failed history request offers a retry and keeps the customer on the Orders tab.

| Catalog | Slovak | English |
| --- | --- | --- |
| Available · 390 px | [Choose photos](sk-first-order.png) | [Choose photos](en-first-order.png) |
| Drafts only · 320 px | [Contact](sk-closed.png) | [Contact](en-closed.png) |

Run `npm run cf:check`, then `IDENTITY_SHOTS=docs/ux/review/03/empty node --test --test-name-pattern='empty history and bag' browser/identity.mjs`. Set `CHROMIUM_PATH` when using a system Chromium.

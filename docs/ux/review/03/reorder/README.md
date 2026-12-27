# Reordering from an archived receipt

| Cart | Slovak mobile · 390 px | English desktop · 1280 px |
| --- | --- | --- |
| Sharing with a second device | [Stop sharing](sk-owner.png) | [Stop sharing](en-owner.png) |
| Using another cart | [Use my cart](sk-joined.png) | [Use my cart](en-joined.png) |
| Private | [Reorder with new photos](sk-private.png) | [Reorder with new photos](en-private.png) |

Only an explicit choice ends sharing or switches carts. Both carts keep their items. A stale tab refreshes the available action when the share changes. A private reorder carries the size, options and number of copies into a fresh upload.

Run `REORDER_SHOTS=/tmp/reorder node --test browser/reorder.mjs` after the local Worker build. The test uses disposable storage and synthetic sessions. It uploads two replacements for four and two prints, checks a second signed-in session and completes checkout at a changed catalog price. The old order stays intact.

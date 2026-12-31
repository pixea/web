# Review 02 · Photo editor

Chromium screenshots from the local Worker use sample products and prices.

| Flow | Slovak | English |
| --- | --- | --- |
| Seven prints from two photos | [Mobile](sk-editor.png) | [Desktop](en-editor.png) |
| Preview a change from seven prints to four | [Mobile](sk-copies.png) | [Desktop](en-copies.png) |
| Move four copies to a new size | [Mobile](sk-sizes.png) | [Desktop](en-sizes.png) |
| Resize only the low-resolution photo | [Mobile](sk-resolution.png) | [Desktop](en-resolution.png) |
| Check the resulting sizes and undo | [Mobile](sk-bag.png) | [Desktop](en-bag.png) |
| Preview a square print with enough resolution | [Detail](sk-crop.png) | [Detail](en-crop.png) |
| Reposition the photo within its print | [Mobile](sk-reposition.png) | [Desktop](en-reposition.png) |
| Select the family photo from two uploads | [Mobile](frame/sk-selected.jpg) | [Desktop](frame/en-selected.jpg) |
| Preview a print in a frame on this device | [Mobile](frame/sk.jpg) | [Desktop](frame/en.jpg) |

[Order in a sentence · #161](instructions/README.md)

## Photos on another device

Confirm the same email address on each device to open the full cart. The guest’s prints carry over when they verify their email.

While visible, the editor and cart check for changes every 1.8 seconds and catch up on reconnect. A subsequent cart edit invalidates undo.

## Framed preview · #105

The frame uses the image already displayed in the editor and its selected crop. It works after a reload and on another device. It stays hidden until the image is available. The browser draws the frame without another image request. Closing it or failing to render it leaves the order unchanged.

To evaluate the example without tracking, give people the same two photos and ask them to pick one for a 10 × 15 cm print. Alternate whether the example is available first. Observe whether they reach the correct order unaided, change their mind about size, or expect a frame to arrive. Ask what they expect to receive before showing the final summary. Record only the outcome and points of confusion.

## Checks

Run `npm run cf:check` and `npm run test:cloudflare` with Node 24, then follow the [browser setup](../../../../browser/README.md).

```sh
PIXEA_REVIEW_EVIDENCE=1 node --test --test-concurrency=1 browser/editor.mjs browser/phone.mjs
EXAMPLE_SHOTS=docs/ux/review/02/frame node --test browser/example.mjs
```

The crop detail shows a 2040 × 1360 original printed at 10 × 10 cm. Tests cover resizing only the affected copies, saving and centering the crop, and transferring the selected position to the print archive. The lab still needs to confirm the 200 PPI threshold and physical trim.

The multi-device tests sign in to the same account in independent Chromium sessions with a local email sink.

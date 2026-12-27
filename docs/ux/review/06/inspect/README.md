# Reviewing a print order

These screenshots come from Chromium running the local Worker with synthetic orders and public Pixea photos.

## #85 · Inspecting photos

Staff can open a photo anywhere in the accepted order. The arrows move across products, including a set that reuses the same original. The crop is read-only. Closing the preview returns focus to the thumbnail that opened it.

| | Slovak | English |
| --- | --- | --- |
| Desktop | [Dark](inspect-sk-dark-1280.png) | [Light](inspect-en-light-1280.png) |
| Phone | [Light](inspect-sk-light-390.png) · [Last set at 320 px](inspect-sk-dark-320.png) | [Dark](inspect-en-dark-390.png) |

## #62 · Reviewing proposed prices

A customer changes a paid €30 order. Four extra copies would add €1.10. Removing one photo would reduce the price by €0.27. A packaging request leaves it unchanged. The recorded payment stays separate throughout.

| | Slovak | English |
| --- | --- | --- |
| More copies | [Customer](mobile-04-review-sk.png) | [Customer](mobile-04-review-en.png) |
| Fewer photos | [Customer in dark mode](mobile-reduction-dark-sk.png) | [Customer in dark mode](mobile-reduction-dark-en.png) |
| Comment only | [Customer](mobile-08-comment-sk.png) | [Customer](mobile-08-comment-en.png) |
| Submitted request | [Staff](desktop-03-comparison-sk.png) · [Dark](desktop-03-comparison-dark-sk.png) | [Staff](desktop-03-comparison-en.png) · [Dark](desktop-03-comparison-dark-en.png) |

## #10 · Preparing the files

The [Slovak](sk-Pixea.txt) and [English](en-Pixea.txt) print sheets use a separate order with repeated filenames. Copies appear in each print filename. Sets have one quantity on their folder. Each sheet lists the paths exactly as stored in the ZIP.

After building with `npm run cf:check`, run the local checks below with Chromium available. Set `CHROMIUM_PATH` when using a system browser.

```sh
STAFF_SHOTS=/tmp/prints CORRECTION_SHOTS=/tmp/prints PRINT_SAMPLES=/tmp/prints \
  node --test --test-concurrency=1 browser/staff.mjs browser/corrections.mjs
```

The sample ZIP, both sheets and all screenshots are written to the specified temporary directory.

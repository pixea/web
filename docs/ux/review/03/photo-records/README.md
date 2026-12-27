# Private print records

The staff order keeps print quantities, framing, dimensions, format and file size visible. Expand **Technical details** or **Technické údaje** for the camera settings and file identifier. These controls remain usable after the photos expire.

| Local fixture | Default | Keyboard expanded |
| --- | --- | --- |
| Slovak, 390 px | [Print list](sk-closed.png) | [Camera settings and multipart ETag](sk-open.png) |
| English, 1280 px | [Print list](en-closed.png) | [Camera settings and multipart ETag](en-open.png) |

Run `STAFF_SHOTS=/tmp/pixea-records node --test browser/staff.mjs` after the local Worker build. The captures use synthetic staff orders and files. The test opens both disclosures with the keyboard and checks access again after expiry.

The upload, correction and gallery tests embed GPS, author, camera and lens serial numbers in a JPEG and check the exact saved fields. The shared-cart test reloads the second item on another device, edits the quantity and checks the updated quote. The editor and correction previews only receive image dimensions from the technical record.

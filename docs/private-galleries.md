# Private gallery pilot

Staff approve a verified account under Users. The approval gives the owner a My galleries link in their account. It does not grant administrator access. Revoking approval stops the owner's invitations. Reapproving an account requires fresh links.

A new gallery is private. Add up to 500 photos, choose a cover and use Create private link. Share the link or the editable message yourself. Only someone holding a valid link can open the delivery without signing in. The application never sends an invitation. Stop sharing before editing the delivery. A new link replaces the old one.

Gallery access requires the original host and a valid invitation. The secret travels in a URL fragment and is exchanged for a host-only HttpOnly session cookie. Images and ZIPs check the current grant and delivery revision again. Favourites live in session storage for one gallery revision. Stopping delivery cannot recall a downloaded file. A photo intentionally added to a private bag or accepted order remains available through that record's own authorization.

An optional studio address uses the shop's existing catalog, prices and guest upload policy. The name and logo are public there. The site identifies Pixea as the printer and fulfiller. Staff messaging, receipts and payment instructions remain Pixea's. The address stays fixed after editing the name, logo or accent. Existing invitations retain the host used when issued. Check DNS, TLS and host routing separately before offering studio addresses. Local tests use only localhost and its subdomains.

## Local checks

With Node 24, installed project and browser dependencies and local Chromium, run these from the project root.

```sh
npm run cf:check
npm run test:cloudflare
CHROMIUM_PATH=/usr/bin/chromium node --test browser/galleries.mjs browser/studio.mjs
node --test browser/gallery-volume.mjs
```

Set `GALLERY_SHOTS` to a local directory for captures. The invitation field is masked. All data, sessions, storage and delivery endpoints in these scenarios are disposable.

## Capacity and delivery cost

The pilot reserves the whole batch in D1 before transferring bytes. A reservation lasts one hour. Retrying a completed upload returns its original acknowledgement. Each supported photo up to 20 MB fits the Images input limit. One upload writes the original and an uncropped JPEG preview. In the six-photo test, six originals and six previews remained after a failed transfer and retry. Creating previews reads the upload body directly. The successful path needs no R2 reads before the manager displays thumbnails.

Each ZIP part contains at most 100 files and 1,000,000,000 original bytes. A full delivery of 500 small files makes 500 R2 metadata checks and 500 original reads across five requests, regardless of purchase. Count preview requests, individual downloads and retries separately. The part cap bounds per-request reads and the amount to repeat after interruption. ZIPs stream one source at a time. A missing or truncated source does not yield a successful complete archive.

| Local measurement | Result |
| --- | --- |
| 500 generated originals of 4,096 bytes in the built Worker | 5 ZIPs, 2,107,110 delivered bytes, 4.1 s on one run |
| Node archive test including fixture generation, decompression and comparison | 239 ms process CPU, 25.7 MB change in resident memory on one run |
| 500 simulated originals of 10 MB | 5 parts, each within the ZIP32 limit |
| 51 simulated originals of 20 MB | One 1 GB part and one 20 MB part |

These are local measurements. The process memory change is not a peak or a Worker billing figure. Before the pilot, verify CPU, peak memory, subrequest limits, read costs and transfer times on an approved isolated preview with representative files. Include cancellation, retries, slow networks and a customer who never orders. No multi-gigabyte remote transfer was performed.

## Inventory

The admin-only `GET /api/gallery/inventory` reports up to 100 objects per page. Supply `next` as the next request's `cursor` until it returns null. Entries report the object type, byte count, age in days and protection reason. There are no private names or file addresses in the report. A current private or shared gallery, guest bag, saved bag or order protects its references. Pending and uncertain records stay protected too.

The proposed review policy allows at least seven days for in-flight work and flags unreferenced objects older than 30 days for investigation. It needs shop approval. Retain every referenced object regardless of age until its own retention policy is agreed. The report is read-only. Neither removing a gallery entry nor ending a share deletes R2 data.

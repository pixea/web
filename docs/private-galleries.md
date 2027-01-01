# Private gallery pilot

In **Users → Roles**, staff can assign Photographer and Admin independently to the same verified account. Everyone keeps Customer. Photographer adds **My galleries** to the account menu. Removing Photographer closes shared links and revokes Studio connections. Restoring it requires new links and a new connection.

Apply migration 0025 and [backfill existing accounts](account-roles.md) before deploying the Worker. Only the account role list controls access. Use the role editor so revocations and studio provisioning happen in the same transaction.

A new gallery is private. Add up to 500 photos, choose a cover and use Create private link. Share the link or the editable message yourself. Only someone holding a valid link can open the delivery without signing in. The application never sends an invitation. Stop sharing before editing the delivery. A new link replaces the old one.

The owner chooses 1–365 days when creating a gallery. The default is 90 days from first sharing. The owner and client see the deadline in Bratislava time. The photographer can include it in the copied message. Extending an active gallery leaves the link, open downloads and favourites intact. A replacement invitation resets download history. A submitted selection stays with its gallery. For a signed-in verified recipient, a completed original or ZIP stream marks the current invitation as downloaded. Preview and anonymous requests leave that record untouched.

Gallery access requires the original host and a valid invitation. The secret travels in a URL fragment and is exchanged for a host-only HttpOnly session cookie. Images and ZIPs check the current grant and delivery revision again. Favourites live in session storage for one gallery revision. Stopping delivery cannot recall a downloaded file. A photo intentionally added to a private bag or accepted order remains available through that record's own authorization.

A studio address opens a private-gallery landing page. The name, logo, tagline and optional website are public there. A studio can set its accent, background tint and heading style in **My galleries → Studio settings** and preview the print form and a gallery before saving. The site identifies Pixea as the printer and fulfiller. Staff messaging, receipts and payment instructions remain Pixea's. The address stays fixed after editing the name, logo or accent. Existing invitations retain the host used when issued. Check DNS, TLS and host routing separately before offering studio addresses. Local browser tests use disposable local bindings, with the branded host mapped to the test Worker.

## Customer galleries

Invitation, unavailable-link and photo pages have their own layout, on both the original host and studio subdomains. The photographer’s name, logo, tagline, website, colours and type lead the page. A small footer credits Pixea for printing and delivery. A browser without an invitation sees only public studio details. The gallery skips the store navigation, account menus and product catalogue pages. The download size is shown outside the button. Deadlines use Bratislava local time without a zone label.

**Print favourites** opens the standard request form with just the selected shots, ready for a description. These items require confirmation. Clients can also start from a recommended product and go directly to its size, copies and crop settings. The product stays fixed in this quick editor. Paper prints and magnets include all favourites or all shots if none are marked. Canvas and panel offers use the first favourite or the cover. The chosen size and the print settings used for the displayed price go into a private cart. Editing, delivery and checkout stay inside the gallery, with a way back to the photos.

## Finished shots and proof selection

Apply migration 0028 before enabling either flow. Existing galleries keep their download permissions. The photographer chooses the delivery mode before first sharing. Stopping and reissuing a link preserves that mode.

- **Finished shots** enables free downloads, ZIP and print ordering.
- **Choose for editing** serves small, watermarked JPEGs only. The client can review the hearts and submit one selection per gallery. A second browser cannot overwrite the selection. Anyone with the invitation can submit it, so create separate galleries for independent clients.
- In **My galleries**, open **Selected**, upload an edited file beside each selected shot, review them and click **Deliver edited shots**. The private link stays the same. Invite the client to reopen it. The client can download or print only the edited files. The photographer can replace an edit until delivery.

Run `node --test browser/proofing.mjs` after the Worker build to exercise access control, submission, editing, ZIP and printing.

## Studio styles

The browser samples up to five colours from the logo. **Read site details** checks a public HTTPS homepage without sending anything to OpenAI. The Worker reads up to 256 KiB for the title, site name, description, theme colour, embedded styles, body style and up to four headings. It can read up to 128 KiB from one same-origin stylesheet within the same 4.5-second deadline. It ignores query strings, imports, redirects, third-party assets, scripts and images. It sends no account cookies.

**Suggest 3 styles with AI** is optional. A verified photographer supplies a logo, a homepage or both. On request the Worker sends the studio name, a normalized PNG up to 280 × 96 pixels if present and selected homepage text, colours and type hints if available. The AI sees the actual logo and structured website clues. Gallery files, account data, invitations, storage keys and raw HTML stay out of the model input. If the homepage is unavailable the photographer can continue with the logo. The source label identifies which inputs were used.

Pixea uses the existing Worker secret `OPENAI_API_KEY` with the OpenAI Responses API and `gpt-6-luna` with low reasoning effort for image input and strict JSON output. Use a separate key in each environment. Storage is disabled on the request. The Worker gives the model 20 seconds and uses the existing `ORDER_LIMIT` binding with an independent per-photographer key. It checks all three proposals for supported type, colours, distinct titles and accents, and plain text of the expected lengths. If the key or limit is missing or the model fails, manual editing and site details remain available.

**Browse fonts** shows the studio name in 18 open fonts grouped by style. The AI picks three different families. An exact match from the homepage takes the first spot when available. Site analysis prefers heading rules to body copy, resolves common CSS variables and ignores standalone font declarations. It cannot see typography applied only by JavaScript. The three original presets remain under **Original**.

Only the studio title and headings change. The Latin and Latin Extended subsets ship with Pixea via Fontsource. A client visiting the shop or a gallery loads only the subsets needed for the chosen family. No font service sees the visit. For a new family, update [the catalogue](../src/studios/fonts.ts), [the CSS imports](../src/studios/font-faces.ts) and [the licence notices](../public/studio-font-licenses.txt). Check its Slovak characters before adding it.

Photographers can compare gallery and print form previews, change each suggestion independently, reset the selected style, or cancel. **Apply to draft** copies only the studio name, tagline, colours and heading style. Only **Save** persists them. The permanent subdomain, website and logo are controlled separately. Suggestions stay in the tab until the source changes, another set replaces them or the page reloads.

## Local checks

With Node 24, installed project and browser dependencies and local Chromium, run these from the project root.

```sh
npm run cf:check
npm run test:cloudflare
CHROMIUM_PATH=/usr/bin/chromium node --test browser/galleries.mjs browser/studio.mjs browser/brand.mjs
node --test browser/gallery-volume.mjs
GALLERY_FULL_SIZE=1 node --test --test-name-pattern="stream over" browser/gallery-volume.mjs
```

Set `GALLERY_SHOTS` for the gallery tests or `BRAND_SHOTS` for the full desktop and mobile role, branding and checkout walkthrough. Use a local directory for captures. The invitation field is masked. All data, sessions, storage and delivery endpoints in these scenarios are disposable.

See the [share message](ux/review/10/share.png), [English count limit](ux/review/10/minimum-1280.png), [Slovak mobile selection](ux/review/10/print-390.png), [studio address](ux/review/10/studio.png) and [branded delivery](ux/review/10/branded.png).

The last command is a separate volume exercise. It creates 500 synthetic 2,000 × 1,500 PNGs with duplicate names and distinct bytes. The local Worker reads about 4.5 GB from the temporary R2 bucket in total. The fixture loads one part at a time and removes it after verification. The client checks every entry in order against its original SHA-256 digest while reading the response. File numbers refer to the gallery position across parts and favourites, so extracting all parts into one folder preserves every duplicate name.

## Capacity and delivery cost

The pilot reserves the whole batch in D1 before transferring bytes. A reservation lasts one hour. Retrying a completed upload returns its original acknowledgement. Each supported photo up to 20 MB fits the Images input limit. One upload writes the original and an uncropped JPEG preview. In the six-photo test, six originals and six previews remained after a failed transfer and retry. Creating previews reads the upload body directly. The successful path needs no R2 reads before the manager displays thumbnails.

Each ZIP part contains at most 100 files and 1,000,000,000 original bytes. A full delivery of 500 small files makes 500 R2 metadata checks and 500 original reads across five requests, regardless of purchase. Count preview requests, individual downloads and retries separately. The part cap bounds per-request reads and the amount to repeat after interruption. ZIPs stream one source at a time. A missing or truncated source does not yield a successful complete archive.

| Local measurement | Result |
| --- | --- |
| 500 generated originals of 4,096 bytes in the built Worker | 5 ZIPs, 2,107,110 delivered bytes, 1.1 s including a subset check on one run |
| 500 generated PNGs of 9,002,954 bytes in the built Worker | 5 ZIPs of 900,307,222 bytes each. All 4,501,536,110 bytes transferred in 271.35 s including client verification |
| Full PNG run including generation, R2 staging, download, verification, cleanup and sampling | 567 s wall time and about 424 s combined process CPU. Peak sampled `workerd` resident memory was 1,227,528 KiB and Node reached 1,083,812 KiB |
| Node archive test including fixture generation, decompression and comparison | 239 ms process CPU, 25.7 MB change in resident memory on one run |
| 500 simulated originals of 10 MB | 5 parts, each within the ZIP32 limit |
| 51 simulated originals of 20 MB | One 1 GB part and one 20 MB part |

### Slow and interrupted downloads

The first two large runs above used the standard adapter. It acknowledged writes while the client was paused. In a separate local check, a client read the first chunk of a 180,061,462-byte ZIP containing 20 PNGs and waited nine seconds. The Worker’s resident memory grew from 294,348 to 569,824 KiB between the request and the end of the pause.

The Worker now passes a request-local callback to the two file routes. The route makes the same access, expiry, revision and file checks before handing off an attachment stream. The Worker waits for the application’s successful response with attachment headers and streams the body directly to the reader. Previews and error responses use the normal path. Production, persistent dev, feature previews and the local test bundle share this entry point.

On the same slow-reader check, memory went from 292,956 to 298,596 KiB. The ZIP completed at the expected byte count. A second full run after the change verified 500 names and hashes across five ZIPs, 4,501,536,110 bytes in total. Reading and verifying the parts took 176.88 s, with 338 s for the full check including staging. Concurrent work varied between runs. The routine test pauses a signed-in 24 MiB ZIP, cancels and retries. Only the completed stream marks that recipient. A completed server stream cannot prove that the client saved a file.

The measurements came from a shared local machine. Sampling recorded process RSS every half second, including local runtime and storage emulation. The 1 GB limit remains provisional. Verify edge CPU, peak memory, subrequest limits, read costs and transfer times on an approved isolated preview. No multi-gigabyte remote transfer was performed.

## Inventory

The admin-only `GET /api/gallery/inventory` reports up to 100 objects per page. Supply `next` as the next request's `cursor` until it returns null. Entries report the object type, byte count, age in days and protection reason. There are no private names or file addresses in the report. A current private or shared gallery, guest bag, saved bag or order protects its references. Pending and uncertain records stay protected too.

The inventory is read-only. An object uploaded within 24 hours is recent. Older objects without a current reference stay in the waiting state until the retention log shows at least 24 hours of orphan observations since the latest upload. Active reservations and the seven-day cart grace period protect files. Removing a gallery entry or stopping sharing leaves R2 objects in place. The scheduled retention process owns final reference checks and removal.

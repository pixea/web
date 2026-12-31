# Photo retention and recovery

Production starts a page of up to 100 objects hourly and again at 03:17 UTC. With cleanup enabled, a separate five-minute job advances unfinished scans between hourly runs. It skips minute zero and stops once the pass ends. The theoretical maximum for a large bucket is 28,900 object visits per day. The daily run also handles notices. The persistent dev preview runs an hourly Durable Object alarm on the shared preview database and bucket. Its first HTML visit starts the timer, which then runs without traffic. It processes notices on the first scan each UTC day. Other branches share the results. Preview mail uses only the preview Resend key and links back to dev.pixea.sk. Access checks are independent of physical deletion.

| Use | Access period | Clock starts |
| --- | --- | --- |
| Guest bag | 30 days | Last saved edit |
| Account bag | 90 days | Last saved edit |
| Cancelled order | 14 days | Staff confirms cancellation of a new unpaid order |
| Completed order | 60 days | Delivery or collection recorded as delivered |
| Gallery | 90 days by default, 1–365 at creation | First share |
| Unreferenced object | At least 24 hours | First observation without references |

Re-sharing does not restart the gallery clock. The photographer can add 1–365 days before expiry. Existing shared galleries and delivered orders without a reliable date receive a full window from cleanup activation. Private drafts have no publication date. Incomplete multipart uploads remain subject to the R2 abort rule.

For complaints and reprints, staff can hold an order through its detail page before the seven-day grace period ends. A hold protects files until released. Releasing a hold restores the original deadline. Check that the complaint is resolved first. After deletion, use the receipt to start a new bag item with replacement photos. Verify the print choices, quantities and current price.

Only known original and thumbnail paths qualify. The Worker checks gallery photos, both types of bag, orders and correction history. A shared file survives the longest reference and grace period. ZIPs stream on demand. No blanket R2 expiration rule is required. A D1 restore cannot restore R2 bytes.

## Release and monitoring

Production runs with both switches enabled. These deployment instructions also describe recovery from a disabled state. After recreating the dev preview, visit its protected home page and verify that the preview retentionLog cursor advances. Never start a second timer for another branch.

1. Rehearse migrations 0007 and 0008 against disposable D1. Test gallery access, opt-out and download tracking using synthetic accounts. Coordinate preview migrations before previewing the new schema.
2. Use the reviewed main release path. With both switches unset, the schedule reports a read-only sample of the first page. It sends no messages and removes no objects. The app still applies expiry when serving requests. Confirm the reference inventory and orphan counts before activation.
3. Configure the staff inbox and Resend. Set the Worker secret PIXEA_NOTICES to enabled for delivery. Only verified account visitors can receive individual gallery warnings. Anonymous activity cannot be matched across devices. A successful streamed response indicates server delivery, not a confirmed save to disk. Customer receipts and order emails omit routine photo deadlines. A cancellation sends one email. Once access expires, the receipt offers to reorder with new photos.
4. Set PIXEA_RETENTION to apply after review to enable the bounded cleanup scan. Monitor the cursor, full-scan duration, D1 reads and failed rows in retentionLog. Actual deletion can lag deadlines by a scan cycle. Check capacity against real volume before rollout. Deleting the switches stops the corresponding scheduled effects. Keep the audit log private.
5. Check failed deletions against remaining references. The hourly and daily maintenance runs each check up to 20 interrupted or failed attempts and advances the `recovery` cursor. Missing objects are marked deleted. Objects still present go through the ordinary scan and all safety checks. A late reference or replacement resets the orphan clock. D1 and R2 have no joint transaction. Use a staff hold well before the cutoff.

With cleanup and notices enabled, a failed scan or deletion queues one staff alert per UTC day in `retentionLog`. A `cleanup:YYYY-MM-DD` row stays pending until the mail provider accepts it. The next scan retries the oldest pending alert with the same idempotency key even after cleanup succeeds. During a D1 outage the Worker can only attempt direct delivery. Check scheduled Worker failures separately if the database or mail provider is unavailable.

## Consent for reminders and offers

Bag reminders and the discount in the delivery email go only to verified accounts with reminders on. `user.reminderLocale` holds `sk` or `en` for them. Regular sign-ups start with the language they signed up in. Opening a guest receipt by email link creates an account with reminders off. It leaves an existing account’s preference unchanged. `NULL` means off, and signing in again never changes it. Accounts created before this default keep their setting. `auto`, an earlier default, sends nothing.

The default is not consent and leaves no record. Ticking the box in the account is. Each consent is one `consent:*` row in `retentionLog` with the address, the exact wording and its times. It moves from `agreed` to `withdrawn` when the customer opts out, and to `confirmed` once the daily run has emailed the confirmation. Failed confirmations are retried daily. Confirmed rows are removed after four years, see § 116 of Act 452/2021. Don't clear them earlier. Restoring an older database can bring back a withdrawn consent, so reapply later opt-outs before enabling notices.

## Complaint records

Keep the original filename, bytes, format, dimensions, print choices, crop and copy count in the order snapshot for the lifetime of the order. Staff can open **Technical details** after the files expire. Replacements belong to the correction record. The original accepted order stays intact.

For new direct uploads, correction uploads and gallery imports, keep only the JPEG camera make, model, ISO, aperture, focal length and exposure when available. Skip GPS, author data and device identifiers. Reading an image header can provide dimensions even when the file exceeds the preview limit. No historical photo backfill is required.

Use the whole-file checksum reported by R2 when available. New gallery originals have a server-computed SHA-256 checksum. A multipart ETag identifies a particular multipart upload and is not a whole-file digest. Editor and correction previews only need the dimensions. Do not copy filenames or EXIF data into the cleanup log.

## Reference checks and monitoring

Migration 0019 adds an object key and order ID index. New orders save purchase items in the immutable snapshot and register their keys in the same transaction. Older orders keep their legacy items. Cleanup indexes up to 20 historical orders per page, tracking progress in the `orderIndex` row in `retentionLog`. Indexed matches can only protect an object. Each page compares one positive result with the full search. A disagreement disables the shortcut for that page. Unmatched and expired references still take the full path, including legacy records, corrections and both kinds of cart. Before deletion the Worker verifies the R2 version and repeats the complete checks.

Inspect the aggregate Photo retention logs for `visited`, `indexed`, `indexMismatch`, `referenceRowsRead` (lookup queries only), `elapsedMs`, `scanAgeMs` and `overdue` (eligible objects already tracked for at least two days). Investigate any mismatch or failed deletion. The `lastScan` row records the end time of the last complete pass and its duration in milliseconds, measured between scheduled ticks. A single-page pass spans zero ticks. Check these values against upload volume. No object names are logged.

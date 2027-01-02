# Storage for photographer galleries

Design proposal, 2 January 2027. The [current setup](../../README.md) uses private R2 storage for originals and thumbnails and Cloudflare Images for processing. The B2 migration below is a proposed way to meet the [gallery cost target](../business/model.md).

## Keep uploads independent of archival transfers

1. Upload to private R2. After validation, record an immutable photo version, byte length and checksum. Make the gallery usable without waiting for Backblaze.
2. Each night, enqueue pending originals for transfer to private Backblaze B2 in Europe. Keep previews on R2. Stream each copy and retry failures in the background. Use the same photo version as the job identity and reconcile interrupted transfers before writing another version.
3. Verify destination size and checksum. Switch the recorded location only if the original version is still current. On failure keep R2 readable and alert staff about persistent failures.
4. Serve a stable Pixea URL. Authorize every request before reading the active private object. Test the B2 delivery path and verify its bandwidth charges before rollout.
5. Remove the staging copy only after a verified switch and a fresh check for readers and references requiring that copy. Reconcile stale jobs, duplicate versions and failed deletions. A delayed job must never restore expired access.

Gallery expiry revokes gallery access. Preserve originals still needed by other galleries, bags, orders, reprints or complaints. Extend the [inventory](https://github.com/pixea/web/issues/54) and [retention checks](https://github.com/pixea/web/issues/175) to both stores and old B2 versions. Test interrupted copies, checksum mismatch, lost acknowledgements, concurrent expiry and retrieval for an open order.

## Can 100 GB fit within €1 per month?

Illustrative marginal costs at published rates checked 2 January 2027. Assume €0.90 per US dollar, decimal GB, a 30-day month, 100 GB retained and another 100 GB of upload traffic per month. That is 10,000 new photos at 10 MB each. Budget a full month of B2 storage plus one billed day of staging per upload. Ignore shared free allowances and invoice rounding.

| Component | Calculation in USD | Approx. EUR per month |
| --- | --- | ---: |
| [B2 originals](https://www.backblaze.com/cloud-storage/pricing) | 0.1 TB × $6.95 | €0.626 |
| [R2 Standard previews](https://developers.cloudflare.com/r2/pricing/) | 5 GB × $0.0185 | €0.083 |
| R2 staging | 100 GB × 1/30 × $0.0185 | €0.056 |
| R2 operations | 20,000 writes × $4.50/million + 10,000 reads × $0.36/million | €0.084 |
| **Storage and transfer operations** | **Before processing and serving** | **€0.85** |

Use the higher R2 rate for planning. Existing eligible subscriptions move to it on 15 March 2027. R2 alone at that rate costs about €1.67 for 100 GB of originals. Measure daily peaks and retry backlog because staging can span multiple billing days.

**About €0.15 remains for everything else.** The estimate excludes preview generation, additional views and downloads, Workers, queues, database usage, taxes and fixed plan costs. B2 includes egress up to three times average stored volume. Budget $0.01/GB for excess traffic unless the delivery route qualifies for free partner transfer. A second permanent copy would change the economics.

## Test the processing cost first

At [Cloudflare Images rates](https://developers.cloudflare.com/images/pricing/), after the shared allowance, one unique transformation for each of 10,000 new photos adds €4.50. Storing 100 GB for a year with little churn costs much less to process than replacing 100 GB monthly.

Benchmark previews generated in the browser or during Lightroom export against server processing. Validate client previews, keep a fallback for unsupported clients and always print from the authorized original. Measure upload completion, time to first preview, fallback rate and cost per account across retention periods. Treat €1 as a target until the complete path has been measured.

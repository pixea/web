# Pixea issue review

[Current issues](https://github.com/pixea/web/issues) · [Review evidence](ux/review/README.md) · [Release checks](release-checks.md)

## Integrated review · 27 December 2026

Order recovery uses a read-only receipt check. Checkout and staff tests follow the same photos into a ZIP, both payment methods, delivery and private feedback. Private gallery transfers now stream through the Worker. The capacity checks still need real deployment measurements. New product warnings identify missing costs. Invoices, partner discounts and customer-specific pricing remain examples.

Live ordering stays paused. Confirm merchant, carrier, legal and sender settings and complete the operational rehearsal before enabling it. Check the linked issues for the remaining work. The original branch list below records the starting point. Later pull requests have integrated and revised these changes on main.

## Original review · 26 December 2026 · [pixea/web](https://github.com/pixea/web) · [Roadmap](https://github.com/pixea/web/issues/57)

**Keep public ordering paused.** The 79 original issues and the new [design brief](https://github.com/pixea/web/issues/139) are all covered below. This is a review snapshot. The issues remain open and no PR was merged. Production, billing, DNS, access rules, sending credentials and live merchant settings were left in place.

### Review order

1. **Guest order** · [#133](https://github.com/pixea/web/pull/133) through [#138](https://github.com/pixea/web/pull/138), then [#140](https://github.com/pixea/web/pull/140) through [#143](https://github.com/pixea/web/pull/143). Start with an anonymous upload. Verify seven copies, a saved bag, two checkout routes, receipt recovery, staff download, fulfilment and feedback.
2. **Customer experience** · [#144](https://github.com/pixea/web/pull/144) through [#147](https://github.com/pixea/web/pull/147). Review [desktop and phone concepts](https://github.com/pixea/web/pull/145), mixed sizes, transfer updates and phone pairing.
3. **Photographer and shop workflows** · [#148](https://github.com/pixea/web/pull/148) through [#152](https://github.com/pixea/web/pull/152). Check private delivery, partner branding, costs, attention and the browser-only framed photo.
4. **Later work and release checks** · Continue from [#154](https://github.com/pixea/web/pull/154). Review offers only in isolated tests. Separate synthetic statements and accounting records from fiscal approval. [Card research #153](https://github.com/pixea/web/pull/153) stands alone on main.

The feature PRs build on each other in that order. Review each against its named base. Preserve commit ancestry when integrating or rebase dependent branches after a squash. Verify the next PR’s base and diff before each merge. Use the screenshots in each UI PR to review the features at that stage.

### Release decisions

- **Shop owner** · Supply the catalog, staff assignment, contact telephone, approved English and Slovak pages, supported carriers, collection fees, Z-BOX data, beneficiary and sender. Calibrate sharpness and crop against a physical print.
- **Fulfilment and accounting** · Decide how to handle changed totals, refunds, waiting thresholds, production holds, matching exceptions, invoice series, VAT, advance payments and Verteco eligibility. Review the synthetic monthly records.
- **Photographer pilot** · Confirm studio domains, email identity, capacity budget, retention and realistic archive size. Rehearse on private hosts before inviting clients.
- **Release owner** · Verify live Access and isolation, sender identity, performance, operating controls and restoration. Leave customer reminders, agent connections and financial integrations disconnected. Pricing examples remain test-only.

### Verification

- The combined code passed lint, the Worker dry run, 67 automated checks, 34 Chromium cases, 17 infrastructure checks and three MCP tests. The browser cases ran in two groups. They include scanning the rendered payment QR and comparing it to the accepted order, plus two rounds of changes to a 100-photo order in English and Slovak.
- The final local baseline recorded 400 requests across both languages with 60 unique photos and no retries, failed requests or outgoing email. The ten six-photo batches took 418 ms at the median and 1,180 ms at p95. Measure again on the deployed preview before drawing conclusions about live performance.
- Each UI branch contains screenshots from the actual local app in `docs/ux`. These use sample records, existing Pixea photos and generated test landscapes. Treat payment codes as test data. No live banking, fiscal submission or customer messaging was performed.
- Local order tests include a changed price, two failed responses, one accepted order, two recipients, an expired or reused access link, account separation, staff ZIP, status changes and one feedback record. The test-only prices never activate on an ordinary Worker.
- Preview migrations 0001 through 0006 were applied in sequence. The shared preview journal contains the initial migration and all six additions. A disposable local upgrade preserved an existing order, had no further migrations on repeat and passed integrity and foreign-key checks.
- The [card comparison](https://github.com/pixea/web/pull/153) passed seven numerical and report checks. The fiscal examples produced the same PDF and monthly records twice. The official MCP client used an in-process test transport. No authorization endpoint or public MCP server was enabled.


## Ready for acceptance review (41)

| Issue | Review | Evidence and remaining work |
| --- | --- | --- |
| [#3 Create custom pages for handling 404 and 500 errors](https://github.com/pixea/web/issues/3) | [#137](https://github.com/pixea/web/pull/137) | Localized missing-page and error recovery. Rehearse a thrown error in a disposable build. |
| [#4 Homepage](https://github.com/pixea/web/issues/4) | [#137](https://github.com/pixea/web/pull/137) [#145](https://github.com/pixea/web/pull/145) | Active products and guest upload on the first screen. Review the print-pair concept. |
| [#8 Order management for admins](https://github.com/pixea/web/issues/8) | [#143](https://github.com/pixea/web/pull/143) [#151](https://github.com/pixea/web/pull/151) | Staff queue, printable instructions and customer note. Confirm review timing. |
| [#9 Dynamic menu and product pages](https://github.com/pixea/web/issues/9) | [#137](https://github.com/pixea/web/pull/137) | Localized navigation and product identity follow available catalog entries. |
| [#10 "Download all" for admins](https://github.com/pixea/web/issues/10) | [#143](https://github.com/pixea/web/pull/143) | Originals and copy manifest streamed as ZIP. Rehearse a large real-world job. |
| [#13 Order configuration for customer + price calculation](https://github.com/pixea/web/issues/13) | [#136](https://github.com/pixea/web/pull/136) | Server quotes recomputed on edit. Compare shop examples and composite products. |
| [#14 Get updates on the order](https://github.com/pixea/web/issues/14) | [#142](https://github.com/pixea/web/pull/142) [#146](https://github.com/pixea/web/pull/146) | Customer receipt with fulfilment and payment states. Verify real notifications separately. |
| [#15 Photo configuration options](https://github.com/pixea/web/issues/15) | [#136](https://github.com/pixea/web/pull/136) [#140](https://github.com/pixea/web/pull/140) [#144](https://github.com/pixea/web/pull/144) | Copy counts, image checks and mixed sizes survive edits and reload. |
| [#16 Fill out order options](https://github.com/pixea/web/issues/16) | [#136](https://github.com/pixea/web/pull/136) [#138](https://github.com/pixea/web/pull/138) | Configured choices and defaults feed the editor. |
| [#18 Get help](https://github.com/pixea/web/issues/18) | [#137](https://github.com/pixea/web/pull/137) | Order help uses the configured contact channels. |
| [#19 Get to know the product](https://github.com/pixea/web/issues/19) | [#137](https://github.com/pixea/web/pull/137) | Check approved product descriptions with the launch catalog. |
| [#22 Markdown for pages](https://github.com/pixea/web/issues/22) | [#137](https://github.com/pixea/web/pull/137) | Approved localized Markdown and supported link handling. Content lives in the repository. |
| [#23 File + form validation and errors](https://github.com/pixea/web/issues/23) | [#136](https://github.com/pixea/web/pull/136) | Retry interrupted uploads and lost replies. Invalid or unavailable items block checkout. |
| [#25 Empty placeholders](https://github.com/pixea/web/issues/25) | [#137](https://github.com/pixea/web/pull/137) [#142](https://github.com/pixea/web/pull/142) | Empty catalog, account and order states include a next action. |
| [#46 Recover the original receipt when checkout succeeds but the response is lost](https://github.com/pixea/web/issues/46) | [#141](https://github.com/pixea/web/pull/141) [#142](https://github.com/pixea/web/pull/142) | Recover one receipt after a dropped response. Recheck a changed quote. |
| [#48 Flag missing material costs before quoting cost-based products](https://github.com/pixea/web/issues/48) | [#150](https://github.com/pixea/web/pull/150) | Missing cost inputs block cost-based quotes. Validate the first priced catalog. |
| [#49 Check photo counts before sending gallery favourites to the print editor](https://github.com/pixea/web/issues/49) | [#148](https://github.com/pixea/web/pull/148) | Enforce photo limits before transferring selected originals. |
| [#50 Resume the same print after email sign-in and review changed bags](https://github.com/pixea/web/issues/50) | [#135](https://github.com/pixea/web/pull/135) [#142](https://github.com/pixea/web/pull/142) [#145](https://github.com/pixea/web/pull/145) | Retry verification, recover the original item and recheck a changed bag. |
| [#52 Show per-photo copy counts for every item in the bag](https://github.com/pixea/web/issues/52) | [#136](https://github.com/pixea/web/pull/136) [#144](https://github.com/pixea/web/pull/144) | Per-file counts and distinct groups in the bag. |
| [#62 Let customers correct the whole order and highlight every change for staff and customers](https://github.com/pixea/web/issues/62) | [#159](https://github.com/pixea/web/pull/159) | Two mobile correction rounds on a paid 100-photo order. Proposals remain separate from production and settlement. |
| [#68 Scan a QR code to upload phone photos into an order started on a laptop](https://github.com/pixea/web/issues/68) | [#147](https://github.com/pixea/web/pull/147) | Removed in [#250](https://github.com/pixea/web/issues/250). Signing in with the same email on both devices opens the same bag. |
| [#69 Let customers order a mix of print sizes from one photo upload](https://github.com/pixea/web/issues/69) | [#144](https://github.com/pixea/web/pull/144) | Ten originals, eleven prints. Confirm volume pricing across size groups. |
| [#75 Start a guest order by uploading photos before choosing print options](https://github.com/pixea/web/issues/75) | [#136](https://github.com/pixea/web/pull/136) | First guest action opens upload. Repeat baseline after integration. |
| [#76 Let the shop edit print sizes, choices and defaults without editing JSON](https://github.com/pixea/web/issues/76) | [#138](https://github.com/pixea/web/pull/138) | Staff controls for existing products, including defaults and ordering. Exercise the launch catalog. |
| [#77 Keep both guest and saved bags when an email code is verified](https://github.com/pixea/web/issues/77) | [#135](https://github.com/pixea/web/pull/135) | Guest and account contents survive concurrent verification without transferring another customer’s photos. |
| [#79 Save the reviewed order and consume its bag once in D1](https://github.com/pixea/web/issues/79) | [#141](https://github.com/pixea/web/pull/141) | D1 compares catalog and bag, stores the snapshot, consumes once and queues both messages. |
| [#82 Open the exact order from email and recover access after the link expires](https://github.com/pixea/web/issues/82) | [#142](https://github.com/pixea/web/pull/142) | Expired, replayed and wrong-account link cases tested. Confirm the default 24-hour window. |
| [#83 Show earlier guest orders in the verified customer’s account](https://github.com/pixea/web/issues/83) | [#142](https://github.com/pixea/web/pull/142) | Verified account history includes earlier guest purchases. |
| [#84 Queue one customer confirmation and one staff alert when an order is accepted](https://github.com/pixea/web/issues/84) | [#141](https://github.com/pixea/web/pull/141) [#142](https://github.com/pixea/web/pull/142) | Customer and staff messages recorded together with the order. No real mail sent. |
| [#85 Let staff inspect the exact photos, copy counts and price on an order](https://github.com/pixea/web/issues/85) | [#143](https://github.com/pixea/web/pull/143) | Staff can inspect submitted photos, options and totals. |
| [#86 Let staff confirm a transfer or record payment collected on delivery](https://github.com/pixea/web/issues/86) | [#143](https://github.com/pixea/web/pull/143) | Separate transfer and collection settlement, exact amount and one record. |
| [#87 Update fulfilment status or ask the customer a question from the order](https://github.com/pixea/web/issues/87) | [#143](https://github.com/pixea/web/pull/143) | Question without status change and ordered updates tested. |
| [#88 Ask once for feedback on a completed order, including guest orders](https://github.com/pixea/web/issues/88) | [#143](https://github.com/pixea/web/pull/143) | Feedback on completed orders, one response per order. |
| [#91 Estimate material usage from product settings and save it with each item](https://github.com/pixea/web/issues/91) | [#150](https://github.com/pixea/web/pull/150) | Private estimates saved with the order, independent of later edits. |
| [#92 Record actual material use and cost against the right order items](https://github.com/pixea/web/issues/92) | [#150](https://github.com/pixea/web/pull/150) | Record actual use and correct individual items. Confirm shared allocations. |
| [#95 Let an approved photographer prepare a private gallery and choose its cover](https://github.com/pixea/web/issues/95) | [#148](https://github.com/pixea/web/pull/148) | Independent approval, private uploads and cover selection. |
| [#97 Share a private gallery with a revocable invitation and a message to copy](https://github.com/pixea/web/issues/97) | [#148](https://github.com/pixea/web/pull/148) | Revocable private invitations, replacement and restrictions. |
| [#98 Download original gallery photos for free, individually or in named ZIP parts](https://github.com/pixea/web/issues/98) | [#148](https://github.com/pixea/web/pull/148) | Originals and named ZIP parts without a purchase. Confirm appropriate size targets. |
| [#99 Let gallery clients mark favourites and download just their selection](https://github.com/pixea/web/issues/99) | [#148](https://github.com/pixea/web/pull/148) | Scoped favourites and selection-only download tested. |
| [#100 Offer prints in the gallery and open the editor with the client’s originals](https://github.com/pixea/web/issues/100) | [#148](https://github.com/pixea/web/pull/148) | Recheck scope and count before handing originals to the editor. |
| [#102 Run a repeatable first-order journey against the local Cloudflare Worker](https://github.com/pixea/web/issues/102) | [#133](https://github.com/pixea/web/pull/133) [Release checks](release-checks.md) | Disposable D1, R2 and mail sink with repeatable Chromium journeys. |

## Shop decisions and content (11)

| Issue | Review | Evidence and remaining work |
| --- | --- | --- |
| [#5 About page](https://github.com/pixea/web/issues/5) | [#137](https://github.com/pixea/web/pull/137) | Approve About copy in both languages. |
| [#6 Contact page](https://github.com/pixea/web/issues/6) | [#137](https://github.com/pixea/web/pull/137) | Email is available. Supply the verified public telephone number. |
| [#20 Single sign-on](https://github.com/pixea/web/issues/20) | [#135](https://github.com/pixea/web/pull/135) | Email verification works. Additional sign-in providers are hidden pending a choice. |
| [#21 Legal](https://github.com/pixea/web/issues/21) | [#137](https://github.com/pixea/web/pull/137) | Obtain reviewed EN/SK terms, privacy, delivery and payment copy. |
| [#58 Prepare the public Pixea storefront for launch](https://github.com/pixea/web/issues/58) | [#137](https://github.com/pixea/web/pull/137) [Release checks](release-checks.md) | Public launch remains paused pending real catalog, contacts, policies and operating checks. |
| [#60 Warn customers when a photo may look blurry at the selected print size](https://github.com/pixea/web/issues/60) | [#140](https://github.com/pixea/web/pull/140) | Tested size-aware warnings. Confirm the provisional 200 PPI threshold with the lab. |
| [#61 Preview which parts of each photo will be cropped at the selected print size](https://github.com/pixea/web/issues/61) | [#140](https://github.com/pixea/web/pull/140) | Compare the centered crop with physical trim and bleed. |
| [#80 Show a scannable PAY by square request for the confirmed order](https://github.com/pixea/web/issues/80) | [#141](https://github.com/pixea/web/pull/141) [#142](https://github.com/pixea/web/pull/142) [Release checks](release-checks.md) | Verify the beneficiary and scan an approved test QR with a supported banking app. |
| [#81 Offer dobierka only for eligible delivery methods and show the full amount due](https://github.com/pixea/web/issues/81) | [#141](https://github.com/pixea/web/pull/141) [#142](https://github.com/pixea/web/pull/142) | Confirm eligible carriers, collection fees and rates. A zero fee differs from disabled. |
| [#93 Compare margin after materials by product, order and period](https://github.com/pixea/web/issues/93) | [#150](https://github.com/pixea/web/pull/150) | Confirm Bratislava date basis, unpaid amounts, refunds and shared costs. |
| [#103 Decide how optional base cost and markup formulas should work alongside existing prices](https://github.com/pixea/web/issues/103) | [#150](https://github.com/pixea/web/pull/150) | Review examples in docs/materials.md. No new default formula. |

## Partial implementation or more verification needed (16)

| Issue | Review | Evidence and remaining work |
| --- | --- | --- |
| [#7 Get notifications on order status](https://github.com/pixea/web/issues/7) | [#142](https://github.com/pixea/web/pull/142) [#143](https://github.com/pixea/web/pull/143) | Acceptance and status mail tested in the sink. Confirm sender, replies and delivery policy. |
| [#12 Checkout](https://github.com/pixea/web/issues/12) | [#142](https://github.com/pixea/web/pull/142) | Guest and returning checkout in two locales. Confirm delivery and payment setup. |
| [#45 Make first visits and photo uploads reliable on the Cloudflare preview](https://github.com/pixea/web/issues/45) | [#134](https://github.com/pixea/web/pull/134) | Local baseline repeated. Collect deployed cold-start, 503, 1102 and CPU evidence. |
| [#47 Keep order emails in sequence and make retries safe](https://github.com/pixea/web/issues/47) | [#142](https://github.com/pixea/web/pull/142) [#143](https://github.com/pixea/web/pull/143) | Ordered outbox, lease and stable retries tested. Define handling after the provider deduplication window. |
| [#51 Validate Packeta Z-BOX destinations and simplify courier address entry](https://github.com/pixea/web/issues/51) | [#142](https://github.com/pixea/web/pull/142) | Configured point IDs, fees and courier suggestions. Confirm actual Packeta feed and freshness. |
| [#53 Prove full-size gallery downloads work before inviting photographers](https://github.com/pixea/web/issues/53) | [#148](https://github.com/pixea/web/pull/148) | 500 small originals streamed in five ZIPs locally. Measure representative bytes, memory and cost. |
| [#54 Check gallery capacity before uploading and account for unused photos](https://github.com/pixea/web/issues/54) | [#148](https://github.com/pixea/web/pull/148) | Capacity reservation, last-slot contention and inventory tested. Agree retention and budget before deletion. |
| [#55 Load pending orders independently of history and margin reports](https://github.com/pixea/web/issues/55) | [#143](https://github.com/pixea/web/pull/143) [#150](https://github.com/pixea/web/pull/150) | Queue reads separate from history and margin. Measure production-scale latency. |
| [#56 Rehearse the Cloudflare release with a configured shop and a rollback plan](https://github.com/pixea/web/issues/56) | [Release checks](release-checks.md) | Preflight and recovery rehearsal. Complete protected live Access, DNS and release checks. |
| [#57 Pixea roadmap from the Cloudflare branch to the first fulfilled order and photographer pilot](https://github.com/pixea/web/issues/57) | [Release checks](release-checks.md) | Integrate in dependency order, review evidence and close tickets only after acceptance. |
| [#59 Carry the photographer’s branding from the studio storefront through checkout](https://github.com/pixea/web/issues/59) | [#149](https://github.com/pixea/web/pull/149) | Studio storefront through checkout. Confirm domain provisioning and email identity. |
| [#66 Show payment confirmation on the open order page as soon as Fio confirms the transfer](https://github.com/pixea/web/issues/66) | [#146](https://github.com/pixea/web/pull/146) [#155](https://github.com/pixea/web/pull/155) | Private two-tab refresh and reconnect verified with staff settlement. Confirm timing and Fio integration. |
| [#71 Give staff a “Needs attention” dashboard for orders that require action](https://github.com/pixea/web/issues/71) | [#151](https://github.com/pixea/web/pull/151) [#155](https://github.com/pixea/web/pull/155) [#159](https://github.com/pixea/web/pull/159) | Mail failures, stage waits, transfer exceptions and waiting or returned corrections. Set thresholds and connect invoice sources. |
| [#74 Review Pixea security end to end and verify remediation of findings](https://github.com/pixea/web/issues/74) | [Release checks](release-checks.md) | Defensive regression coverage only. Independent review, operational evidence and live controls remain open. |
| [#96 Give each photographer a stable studio address and visual identity](https://github.com/pixea/web/issues/96) | [#148](https://github.com/pixea/web/pull/148) [#149](https://github.com/pixea/web/pull/149) | Studio identity and routing tested on synthetic hosts. Verify live hostnames and certificates. |
| [#139 Make Pixea feel inspiring from the storefront and sign-in to the first print order](https://github.com/pixea/web/issues/139) | [#145](https://github.com/pixea/web/pull/145) | Review desktop and mobile print-pair concepts. Confirm photography, contrast, email consistency and unprompted on-device journeys. |

## Prototypes and test fixtures (11)

| Issue | Review | Evidence and remaining work |
| --- | --- | --- |
| [#63 Automate Pixea PDF invoices, advance payments and consecutive numbering](https://github.com/pixea/web/issues/63) | [#156](https://github.com/pixea/web/pull/156) | Disposable series and sample document only. Accountant must define VAT, numbering, supply and advance rules. |
| [#64 Match incoming Fio bank transfers to Pixea orders automatically](https://github.com/pixea/web/issues/64) | [#155](https://github.com/pixea/web/pull/155) | Synthetic statements match tagged transfers once. Confirm account, import schedule and ambiguity rules. |
| [#65 Deliver Pixea’s structured e-invoices through Verteco](https://github.com/pixea/web/issues/65) | [#156](https://github.com/pixea/web/pull/156) | Compare a common document record. Verteco registration, UBL validation and transmission remain open. |
| [#67 Prepare a monthly accounting export of invoices, payments, refunds and balances](https://github.com/pixea/web/issues/67) | [#156](https://github.com/pixea/web/pull/156) | Reconcile two sample months. Confirm accounting format and add staff export access. |
| [#70 Send an optional reminder to customers who leave a saved order unfinished](https://github.com/pixea/web/issues/70) | [#157](https://github.com/pixea/web/pull/157) | Eligibility and local retry checks. No scheduler or sender. Confirm consent, opt-out, timing and cap. |
| [#73 Give AI agents full UI parity through customer and private back-office MCP servers](https://github.com/pixea/web/issues/73) | [#158](https://github.com/pixea/web/pull/158) | Local SDK discovery, shared quotes, staff reads, revocation and route coverage. Full client authorization, actions, parity and cost proof pending. |
| [#89 Let staff configure a thank-you discount and award it once per feedback response](https://github.com/pixea/web/issues/89) | [#154](https://github.com/pixea/web/pull/154) | Feedback policy and one award. Available only in opt-in disposable pricing tests. |
| [#90 Apply an earned feedback discount to one eligible purchase](https://github.com/pixea/web/issues/90) | [#154](https://github.com/pixea/web/pull/154) | Single redemption, stale quotes and retry behavior. No live rewards. |
| [#94 Preview and apply a customer-specific reduction of Pixea’s margin](https://github.com/pixea/web/issues/94) | [#154](https://github.com/pixea/web/pull/154) | Compare €80 markup and €75 margin-rate outcomes. No customer prices changed. |
| [#101 Apply a photographer’s optional print discount only to eligible gallery items](https://github.com/pixea/web/issues/101) | [#154](https://github.com/pixea/web/pull/154) | Read-only comparison. Confirm allowed rates, provenance and stacking before pricing gallery items. |
| [#105 Explore an illustrative finished product after photo upload](https://github.com/pixea/web/issues/105) | [#152](https://github.com/pixea/web/pull/152) | Browser canvas for a newly selected file. Check user understanding in a design review. |

## Research (1)

| Issue | Review | Evidence and remaining work |
| --- | --- | --- |
| [#104 Compare card costs at low volume and evaluate direct-transfer incentives](https://github.com/pixea/web/issues/104) | [#153](https://github.com/pixea/web/pull/153) | Review modeled low-volume fees and current provider terms. Keep cards and incentives off. |

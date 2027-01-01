# First-order rehearsal

Keep ordering paused until the shop signs off on the catalog, staff, delivery and payment combinations, beneficiary, sender, reply address, contact details and both languages of customer policies. Keep indexing off. Verify each product formula with the shop against real sizes and finishes. Never use a screenshot QR to pay.

## Before deploying

1. From a clean checkout, follow the [local rehearsal](../browser/README.md#rehearse-locally). Run `npm run db:migrate` twice on disposable storage. Keep an existing test order and original across the upgrade. Check the journal and foreign keys. Apply the reviewed migrations once, in numeric order, to the verified preview database. Review the [automatic production migration list](../infra/README.md#production-migrations). Schedule incompatible changes separately.
2. Compare the deployment revision and configured D1 and R2 targets with the pinned values in [infrastructure](../infra/README.md). Stop if they overlap, cannot be identified, or do not match the journal. Keep production secrets and payment credentials out of preview builds. Check the approved origin, sender verification and mail recipients outside logs.
3. Behind Access, verify anonymous denial and approved sign-in. Test an unapproved address only with an authorized tester. Confirm both storefront languages still return noindex. Check deployment and version URLs and the direct file routes. Verify cross-branch synthetic order and original persistence without using customer data.
4. Place one transfer and one collection order on a disposable shop. Recover the same receipt from a lost reply. Verify exact print counts, amounts, seller and delivery details, customer access, staff originals, settlement, delivery messages and a single feedback request. Check the QR on a physical device with the shop. Do not send a transfer. Rehearse separate pilot DNS and certificates before accepting gallery originals.
5. The release owner records the tested commit, tester, results, unresolved risks and rollback target. After approval, enable indexing only on the approved public routes. Keep auth, account, checkout, receipt, studio invitations, private media and staff pages excluded. Verify actual headers and metadata again after the change.

## Recovery

Pause rollout on any access failure, missing original, incorrect total, duplicate acceptance or uncertain notification. Preserve the journal, orders, outbox, sessions and originals. Stop affected writers, restore a compatible Worker with its matching bindings using the [recovery procedure](../infra/README.md#recovery), or enter maintenance. Record the last confirmed writes. Resolve incompatible schema changes with a reviewed forward migration. Reconcile payment and mail state before retrying. Recheck existing receipts, access and file bytes before reopening.

## Security sign-off for #56

Run the [security rehearsal](security-review.md) for [#74](https://github.com/pixea/web/issues/74) on the integrated commit. Keep public ordering and wider MCP access on hold while release blockers remain. Record the local allow and deny results separately from deployed policy checks, provider permissions, staff offboarding and a paired data restore. Link the restricted decision record privately. Publish only the revision, aggregate outcome and release decision here.

## Control coverage

| Control | Local evidence | Remaining release check |
| --- | --- | --- |
| Guest and account separation | journey, identity, checkout and editor suites | Two physical devices and live session revocation |
| Private originals and invitations | phone, galleries, gallery-volume, studio and staff suites | Realistic original sizes, independent studios, retention and restore |
| Staff authorization | staff, settings, materials, attention and bank suites | Live role assignments and revocation |
| Money and mail | acceptance, checkout, transfers, rewards and accounting fixtures | Provider retry window, bank feed, refund and fiscal approval |
| Agent connections | SDK client, separated tools and revocation fixture in mcp | Real authorization, per-action confirmation and cost ceilings |
| Operations | infrastructure and release tests | Restricted review of logging, key rotation, backups, rollback, incident contacts and access policy |

These checks cover expected access and denial paths. Independent review, a live restore and operational sign-off remain outstanding. Keep sensitive findings in restricted tracking.

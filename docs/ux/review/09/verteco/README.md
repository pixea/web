# Outbound eFaktúra · #65

Synthetic D.MEDIA order, local Worker, January 2027. The test service accepted a €12 advance, returned delivery and separate tax responses for it and rejected the subsequent €30 supply. The payment stayed at €12 throughout.

| Staff view | Pending | Delivered with C5 reservation | Advance accepted | Rejected supply |
| --- | --- | --- | --- | --- |
| Slovak · mobile dark | [Submission](sk-pending.png) | [Tax report](sk-report.png) | [Supply](sk-delivered.png) | [Delivery issue](sk-review.png) |
| English · desktop | [Submission](en-pending.png) | [Tax report](en-report.png) | [Supply](en-delivered.png) | [Delivery issue](en-review.png) |

[Setup and verification](../../../../verteco.md)

## Independent XML checks

| Document | UBL 2.1 XSD | EN 16931 | Peppol BIS Billing |
| --- | --- | --- | --- |
| Payment invoice 388 | Pass | Pass | Pass |
| Supply 380 with negative advance reference 130 | Pass | Pass | Pass |
| Itemized credit 381 | Pass | Pass | Pass |

Validated locally against the OASIS schemas and the two public Peppol Schematron rule files using SchXslt 1.10.1 and Saxon-HE 10.9. No failed assertions. No network delivery or provider credentials were used.

| Rule file | SHA-256 |
| --- | --- |
| CEN-EN16931-UBL.sch | `268d4f7a2688676695e6c69cba6fba69a6802604fee12cb544a6b30ff09555a3` |
| PEPPOL-EN16931-UBL.sch | `f637444fab75a6da7e5004f94a6de8e71383ef5658dafe6c68925103b17ea148` |

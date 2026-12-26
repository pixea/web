# Card costs for a Slovak print shop

**26 December 2026 · EUR · research for [#104](https://github.com/pixea/web/issues/104)**

Keep direct bank transfer at the regular price and offer dobierka (payment on delivery) separately where eligible. While checkout has no cards, a transfer discount or free delivery would reduce revenue without saving card fees. Keep both incentives disabled.

If customers need cards, request a written SumUp hosted checkout quote first for small baskets. For mostly standard EEA cards above €25, compare Stripe Checkout first. At five €10 orders the difference is only €0.75 a month. Avoid a monthly plan or custom card form for savings of that size. No provider has been chosen.

## Monthly processing cost

Each cell shows **month / paid order (effective rate)**. Each order has one successful online charge for the full price including VAT and delivery. Assume EUR settlement, no currency conversion, no subscriptions and no other account costs. Zero is the modeled processing bill only. A dash means no paid orders.

| Monthly orders |           SumUp online |    Stripe standard EEA |     Stripe premium EEA |
| -------------: | ---------------------: | ---------------------: | ---------------------: |
|              0 |              €0.00 / — |              €0.00 / — |              €0.00 / — |
|      1 × €5.00 |  €0.13 / €0.13 (2.60%) |  €0.33 / €0.33 (6.60%) |  €0.39 / €0.39 (7.80%) |
|     5 × €10.00 |  €1.25 / €0.25 (2.50%) |  €2.00 / €0.40 (4.00%) |  €2.65 / €0.53 (5.30%) |
|    10 × €25.00 |  €6.30 / €0.63 (2.52%) |  €6.30 / €0.63 (2.52%) |  €9.50 / €0.95 (3.80%) |
|    10 × €50.00 | €12.50 / €1.25 (2.50%) | €10.00 / €1.00 (2.00%) | €16.50 / €1.65 (3.30%) |

The model rounds each fee half up to cents. At €25 both standard calculations give €0.625 before rounding. Ten such charges cost €6.30 in this model, versus €6.25 using the unrounded rates in [#44](https://github.com/pixea/web/blob/a530900b2d17b6fccce252bb673754d451ed826d/docs/card-payments.md). Confirm billing precision before budgeting.

**Break-even.** With identical orders and no monthly charges, volume scales the savings. Before rounding, 2.50% equals 1.50% plus €0.25 at €25. If premium EEA cards account for share `p` of charged value, Stripe's average rate is `1.50% + 1.30% × p`, plus €0.25 per payment. Assuming SumUp still charges 2.50%, the break-even average basket rises to €28.74 at 10% premium and €71.43 at 50%. At a premium share of 10/13 (about 77%) or higher, Stripe remains more expensive at every basket size. Compare actual orders near a tie.

## Direct-transfer offers

The figures below show **change in gross cash per customer who would otherwise pay by card**. Compare two independent offers on the same basket, either 1% of the full order or a waiver of the €3 delivery charge included in it. Carrier costs stay the same. Neither offer applies to dobierka. These figures exclude tax adjustments, bank fees, reconciliation time and unpaid orders.

|  Order | 1% cost | 1% vs SumUp | 1% vs standard Stripe | €3 vs SumUp | €3 vs standard Stripe |
| -----: | ------: | ----------: | --------------------: | ----------: | --------------------: |
| €10.00 |   €0.10 |       €0.15 |                 €0.30 |      −€2.75 |                −€2.60 |
| €25.00 |   €0.25 |       €0.38 |                 €0.38 |      −€2.37 |                −€2.37 |
| €50.00 |   €0.50 |       €0.75 |                 €0.50 |      −€1.75 |                −€2.00 |

For the whole shop, multiply the avoided fee by the number of card customers who switch. Subtract the offer cost for **every** qualifying transfer, including existing transfers, and any extra handling costs.

- **1% off.** At €25, at least 25/63 (about 39.7%) of recipients must switch from cards to cover the discount. Four switches among ten transfers save €0.02. Three lose €0.61. With no switches the loss is €2.50.
- **Free delivery.** Ten €25 transfers with no switches cost €30. Even ten switches lose €23.70. Even if every recipient switches, the avoided fee must average €3 to break even. Before rounding that requires €120 at SumUp or about €183.33 at standard Stripe. The first fees rounding to €3 occur at €119.80 and €183.00 respectively.

Reproduce both tables with `node scripts/card-payments.mjs`. Run `node --test tests/card-payments.test.mjs` to check the arithmetic and published rows.

## Merchant costs and terms

Public sources below were checked on 26 December 2026. Ask for the Slovak merchant agreement and an itemised EUR quote for online photo printing before signing. Confirm the named integration, card mix, any minimum billing, idle months, payout route, reserves, tax and dispute costs. Unknown charges are excluded from the calculations.

| Base terms        | SumUp pay as you go                                                                                                                                                                                                                                                                                       | Stripe standard pricing                                                                                                                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Setup and monthly | [Slovak tariff][su] lists €0 setup, €0 monthly and no monthly minimum. No reader needed.                                                                                                                                                                                                                  | [Slovak pricing][st] lists no setup or closure fee. Pay as you go, €0 monthly modeled. No monthly minimum found in the public tariff.                                                                        |
| Successful charge | [2.50% online][su-fee], no fixed amount listed. Includes payment links and online store. Confirm this for [hosted checkout or API][su-api] in [Slovakia][su-sk].                                                                                                                                          | [Standard EEA 1.50% + €0.25][st-pay]. Hosted Checkout included. [€0.50 minimum charge][st-min] in EUR.                                                                                                       |
| Settlement        | [Business account][su-bank] by default, €0 monthly, no minimum balance, free EUR transfers. [Next day by 07:00][su-out] including weekends. External bank payout if offered takes 1–2 business days, with bank credit quoted at 2–3 business days from dispatch. Confirm timing, fees and payout minimum. | [Normal payout][st-out] free to initiate, €1 minimum. Settlement initially 7 calendar days, then 3 business days if eligible. First payout typically 7–14 days. Schedule and bank delays can extend receipt. |
| Inactivity        | After two inactive years SumUp may send notice. No response within 30 days means closure, with funds recoverable via support ([general terms §13][su-gen]).                                                                                                                                               | A dormant positive balance may pass to public authorities under unclaimed property law ([financial terms §3.2][st-law]).                                                                                     |

Neither inactivity provision quotes a dormancy fee. SumUp's [§16][su-law] requires consent for a merchant-imposed minimum above €1. Confirm the actual online transaction floor separately.

### Conditional costs excluded above

| Event                 | SumUp                                                                                                                                                      | Stripe                                                                                                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Other cards and plans | Verify rate by card origin and class. The €19/month Plus plan advertises 0.99% for in-person payments.                                                     | Premium EEA 2.80%, UK 2.50%, other international 3.15%, each plus €0.25. Add 2% where conversion is required.                                                          |
| Card refund           | [Full or partial][su-ref]. SumUp recovers payment plus applicable fees under §19. Verify processing fee retention, any extra fee and funding after payout. | No extra refund fee. Original processing and currency conversion costs stay charged.                                                                                   |
| Chargeback            | [Slovak help][su-cb] lists €10 non-refundable. Confirm whether this covers all investigation or mediation fees reserved by §18.                            | €20 per dispute received. Manual response adds €20, returned on a win. Optional Smart Disputes lists 30% of the amount on a win. Confirm the applicable response path. |

Both processors may hold reserves. The sale amount is separately at risk. At ten €25 payments, one chargeback takes the modeled SumUp fees to €16.30 and Stripe standard to €26.30 before any response or additional costs.

## Which offers could be shown?

| Option                                     | Assessment                                                                                                                            | Decision                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Increase the ordinary total for card users | Slovak law prohibits a payment-instrument fee. Renaming it or adding it at the last step does not cure it.                            | Prohibited.                                                                  |
| 1% reduction for direct transfers          | Permitted in principle under payment law with advance notice. Application of prior-price rules depends on the offer and presentation. | Hold for written local legal and acquirer review.                            |
| Free delivery for direct transfers         | A selective postage fee risks treatment as a surcharge. The modeled baskets lose money.                                               | Avoid. Obtain written confirmation of scheme treatment before reconsidering. |

### Payment and consumer law

- **Slovakia.** [Act 492/2009 §44(3), version from 1 May 2026][sk-pay] bars the payee from charging for use of a payment instrument, protects discounts and requires notice before payment starts. [Act 108/2024 §§5, 7, 15 and 17, version from 27 September 2026][sk-shop] covers prices, delivery, online ordering and price cuts. For a goods price reduction, display and calculate from the lowest price in the prior 30 days, or since first sale if shorter.
- **EU payments.** [Regulation 2015/751 Art 11][ifr] bars scheme and acquiring restrictions on steering within scope, preserving rules on charges and reductions. [PSD2 Arts 60 and 62][psd] require advance disclosure, protect steering and bar surcharges on regulated cards and covered SEPA payments. Member states can go further. The cost ceiling in [Directive 2011/83/EU Art 19][crd] gives no permission to bypass the Slovak ban.
- **EU pricing.** [Directive 98/6/EC Art 6a][pid] covers announced price reductions. [Commission guidance §§1.1 and 3][guide] distinguishes tied conditional offers and services, which remain subject to unfair-practices rules. The examples do not decide these exact payment conditions. Have Slovak counsel review each offer, including whether the printed goods need a prior price.

### Provider and network rules

- **Providers.** [Stripe Payments §3.4, modified 28 September 2026][st-law] requires compliance with network and legal limits on surcharges. [SumUp payment terms §§10, 16–19, effective 10 December 2024][su-law] require sale terms at least as favourable to cardholders as to cash customers and bar extra charges. Obtain a written review of the proposed totals for each method, including treatment of delivery.
- **Visa.** [Rules dated 24 October 2026][visa] §1.5.4.2 allows steering while preserving customer choice. §1.5.5.2 restricts additions above the normal or advertised price. The Europe notice provision cannot override Slovak law. §1.5.4.13 addresses US incentives.
- **Mastercard.** [Rules dated 1 December 2026][mc] §§5.12.1–2 and Europe amendments address brand choice, non-discrimination and charges. The general rule allows cash discounts and requires equal postage on like transactions absent express written permission. Ask the acquirer how this applies to a transfer waiver in the EEA and whether Mastercard permission is needed.

**Display if cleared.** Show the genuine regular price, eligible methods and delivery restrictions by the start of ordering. State the saving, calculation basis and exclusions beside the transfer option. Keep the card price at the advertised regular amount. Show the selected method, goods, VAT-inclusive total, delivery and discount immediately before commitment. Recalculate when the buyer switches. Use “Objednávka s povinnosťou platby” or an equally explicit payment button and confirm the same figures on a durable medium ([§17][sk-shop], [Arts 6 and 8][crd]). Check applicable law and network editions again before launch.

[su]: https://www.sumup.com/sk-sk/cennik/
[su-fee]: https://help.sumup.com/sk-SK/articles/4oI3qHHji2I2S9dyvRfec3-ceny-poplatky
[su-bank]: https://www.sumup.com/sk-sk/firemny-ucet/cennik/
[su-api]: https://developer.sumup.com/online-payments/
[su-sk]: https://developer.sumup.com/resources/glossary/countries/
[su-out]: https://help.sumup.com/sk-SK/articles/3LmA9XV15VHbcJvl6YVpyX-poukazovanie-platieb
[su-ref]: https://help.sumup.com/sk-SK/articles/3IXN9yTldqaeEMcM0nUTDp-refundacia-transakcii
[su-cb]: https://help.sumup.com/sk-SK/articles/lokyzgPzVxlmrvJB1w0ap-spochybnenie-platby-priebeh-spatnej-uhrady
[su-law]: https://www.sumup.com/sk-sk/podmienky/platba/
[su-gen]: https://www.sumup.com/sk-sk/podmienky/
[st]: https://stripe.com/en-sk/pricing
[st-pay]: https://stripe.com/en-sk/payments/pricing
[st-min]: https://docs.stripe.com/currencies#minimum-and-maximum-charge-amounts
[st-out]: https://docs.stripe.com/payouts
[st-law]: https://stripe.com/en-sk/legal/ssa-service-terms
[visa]: https://usa.visa.com/content/dam/VCOM/download/about-visa/visa-rules-public.pdf
[mc]: https://www.mastercard.com/content/dam/mccom/shared/business/support/rules-pdfs/mastercard-rules.pdf
[sk-pay]: https://static.slov-lex.sk/static/SK/ZZ/2009/492/20260501.html
[sk-shop]: https://static.slov-lex.sk/static/SK/ZZ/2024/108/20260927.html
[ifr]: https://eur-lex.europa.eu/eli/reg/2015/751/oj/eng
[psd]: https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A02015L2366-20250117
[crd]: https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A02011L0083-20260927
[pid]: https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A01998L0006-20220528
[guide]: https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A52021XC1229%2806%29

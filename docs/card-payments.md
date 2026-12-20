# Card payments for a Slovak shop

Initial comparison on 20 December 2026. Cards and bank-transfer incentives remain disabled. The current checkout offers only direct transfer and payment on delivery.

## What changes at low volume

Assume EUR transactions, domestic standard EEA consumer cards, one charge per order, no FX, refunds or disputes, no optional subscriptions, and amounts inclusive of delivery. The [Slovak SumUp price list](https://www.sumup.com/sk-sk/cennik/) shows 2.50% for online payments, including links. Its pay-as-you-go plan has no monthly fee, initial cost or monthly minimum. Confirm that the same rate applies to Pixea's intended API and merchant category. [Stripe Slovakia](https://stripe.com/en-sk/pricing) lists 1.50% plus €0.25 for standard EEA cards, with no setup fee. Stripe retains processing and conversion fees on card refunds. Premium and non-EEA cards need separate modeling.

| Orders per month | Order value | SumUp online | Stripe standard EEA | 1% transfer incentive | Waive €3 shipping |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0 | — | €0 | €0 | €0 | €0 |
| 5 | €10 | €1.25 (2.5%) | €2.00 (4%) | €0.50 | €15 |
| 10 | €25 | €6.25 (2.5%) | €6.25 (2.5%) | €2.50 | €30 |
| 10 | €50 | €12.50 (2.5%) | €10.00 (2%) | €5.00 | €30 |

The table uses unrounded rates to compare monthly economics. Rounding each €0.625 fee to €0.63 adds €0.05 across ten orders. Zero means no modeled processing cost, subject to confirmation of any account-level and inactivity fees. The theoretical crossover is €25 per order. Commission alone favors SumUp below that and Stripe above it. At €25, replacing a card payment with a direct transfer saves approximately €0.38 after a 1% incentive, before any bank fee or staff time. Waiving €3 instead costs about €2.38 more than accepting the card. Existing transfer customers also receive the incentive without avoiding a card fee.

## Before offering a discount

[Slovak Act 492/2009, §44(3), effective 1 May 2026](https://static.slov-lex.sk/static/SK/ZZ/2009/492/20260501.html) prohibits the merchant from charging for use of a payment instrument and requires disclosure of a discount before payment begins. [PSD2, Articles 60 and 62](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32015L2366) covers prior disclosure, steering, and restrictions on surcharges. Show the regular price, genuine transfer benefit, conditions and final total before confirmation. Do not add a card surcharge. Payment on delivery is separate.

Both the 1% discount and free shipping remain **uncleared**. Verify the proposed display and reference price under Slovak consumer law, confirm whether the shipping benefit is treated as a discount, and get written confirmation of processor and network terms for each offer. Check merchant agreements for settlement fees, minimums, inactivity, refunds and chargebacks before selecting a provider. Neither headline price alone establishes the lowest all-in cost.

## Merchant terms and conditional costs

Sources reviewed on 20 December 2026 for a Slovak business accepting EUR. Confirm the final contract and the actual mix of consumer, business and foreign cards before committing.

| Cost | Stripe standard | SumUp pay as you go |
| --- | --- | --- |
| Setup and monthly cost assumed | €0 setup, no subscription modeled | €0 setup and €0 monthly |
| Minimum and inactivity | No commitment modeled. Obtain written terms for dormant months. | No monthly minimum advertised. Verify dormant-account terms. |
| Settlement | No separate payout cost modeled. Confirm the free schedule, bank and currency. | SumUp business account by default. Confirm availability, fees and timing for payout to Pixea's own bank. |
| Card refund | No additional refund fee. Original processing and currency fees are retained. | Terms allow recovery of the original payment plus fees. Verify the fee schedule and treatment of the initial processing fee. |
| Dispute | €20 per dispute received. Another €20 to counter manually, refunded if won. The disputed sale is separately at risk. | Disputed amount at risk. SumUp reserves the right to bill investigation or mediation fees. Obtain a written amount. |

See [Stripe Payments pricing](https://stripe.com/en-sk/payments/pricing), [Stripe Payments service terms §3.4, modified 28 September 2026](https://stripe.com/en-sk/legal/ssa-services-terms), and [SumUp Slovakia payment terms §§10, 16, 18 and 19, effective 10 December 2024](https://www.sumup.com/sk-sk/podmienky/platba/). A single €20 dispute fee exceeds the base card costs of any month modeled above. Neither table includes refunds, chargebacks, tax on fees or optional services.

## Transfer offers and disclosure

[EU Regulation 2015/751, Article 11](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32015R0751) prohibits scheme and acquiring restrictions that prevent merchants from steering customers toward a preferred payment instrument within its scope. It preserves applicable rules on charges and reductions. Slovakia's §44(3) separately protects the ability to offer a reduction and requires advance notice.

| Transfer-only offer | Payment-law reading | Merchant and network position | Launch decision |
| --- | --- | --- | --- |
| 1% off | Allowed in principle as a genuine, disclosed reduction. | Stripe restricts surcharges. SumUp requires terms at least as favorable as cash and bars extra charges. Confirm that the proposed transfer comparison complies. | Restricted pending review of consumer pricing rules and confirmation of terms. |
| Free shipping | Unclear whether the shipping presentation qualifies for exactly the same treatment. | Mastercard's general rule requires comparable fees on like transactions, including postage. Get written confirmation for the EEA before waiving it selectively. | Unclear. Keep disabled. |

The [Visa public rules, 24 October 2026](https://usa.visa.com/content/dam/VCOM/download/about-visa/visa-rules-public.pdf), §1.5.5.2, restrict adding to the advertised or normal price. The explicit incentive language in §1.5.4.13 is US-specific. The [Mastercard Rules, 1 December 2026](https://www.mastercard.com/content/dam/mccom/shared/business/support/rules-pdfs/mastercard-rules.pdf), §§5.12.1 and 5.12.2 and their Europe amendments, address nondiscrimination, brand choice and fees. The Canadian discount provision does not establish a Slovak permission. Seek confirmation of the proposed checkout display from the acquiring bank and local counsel.

If cleared, quote the standard price from the first product view, show the conditional saving and final amount next to each eligible method before the buyer confirms, and never inflate the regular price when a customer picks a card. Always keep payment on delivery separate. At €10, €25 and €50 the modeled per-order card fees are respectively €0.25, €0.625 and €1.25 for SumUp and €0.40, €0.625 and €1.00 for Stripe. A €3 shipping concession only breaks even on avoided processing above €120 with SumUp or €183.33 with Stripe under these assumptions. Prefer direct transfer at the standard price initially. If cards become necessary, request SumUp's API quote first for sub-€25 baskets or Stripe's standard terms for larger orders.

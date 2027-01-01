# Feedback rewards

Only the verified buyer can respond to a delivered order. Customers can leave private feedback without giving permission. Earlier responses stay private and cannot earn a discount later.

Choosing the optional publication checkbox grants one discount, 5% unless an admin changes it, even for criticism. There is no minimum order value. The response, permission version, language and time are saved together. Refreshing or submitting twice cannot change the outcome.

The percentage is set in Hodnotenia → Odmeny, from 0 to 20. Zero offers no discount. The permission version names the percentage the customer saw, such as `pixea-quote-5-v1`. If the offer changes while the form is open, the response is not saved and the customer sees the new offer. Discounts already given keep their percentage.

We ask for feedback in the delivery email only. A separate request or reminder would be advertising that needs its own consent.

## Overview

Hodnotenia → Prehľad counts what responses praise and criticise. Pixea guesses topics from a fixed list of Slovak and English words on the server, so no response is sent to another service. Staff can correct each response, and the correction replaces the guess. A response with any criticism counts as critical. It counts as answered once staff write to the customer about that order.

## Publishing an excerpt

In Hodnotenia, mark or type a continuous excerpt of up to 300 characters that preserves the original meaning. Remove names, contact details and anything that could identify the buyer. Skip an entry if an anonymous excerpt would misrepresent the response. The form rejects edited wording, links and common contact patterns. Staff still need to check names and identifying details.

An approved excerpt replaces the previous quote in that language on Contact. The caption discloses the discount. Staff can hide the quote under Na webe. The buyer can withdraw permission from the order at any time. Neither action restores an earlier quote or revokes the discount.

## Checkout

The oldest available discount applies automatically to the verified account’s next eligible order. It has no expiry. A reminder link cannot spend account rewards. Sets, delivery and payment fees are excluded. Existing discounts, including gallery reductions, prevent a second discount on the same order. A [saved-cart reminder](ux/review/05/reminders/) has its own separate offer.

A €10 print order with €2.50 delivery costs €12 after the discount. Checkout rounds the aggregate print saving to cents, assigning each line the difference between successive rounded running totals. A zero saving preserves the discount for a later order. One D1 transaction accepts the order, redeems the award, clears the cart and queues notifications. A stale award or changed price requires another review. Recovering a receipt returns the original saving.

## Synthetic policy tests

Only the disposable Worker with `PIXEA_ENVIRONMENT=test` exposes the former configurable policy. Its fixed and random percentages and fee-inclusive thresholds are isolated from the shop’s own rule. A test grants one outcome at feedback time and applies the highest available synthetic reward first. Production and branch previews ignore those policies.

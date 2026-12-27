# Feedback rewards

The settings page, earning and redemption run only in the disposable Worker tests with `PIXEA_ENVIRONMENT=test`. Preview and production cannot issue or apply feedback rewards, even if an old configuration exists. The shop must approve a feedback policy before rollout. Approved [saved-cart reminders](ux/review/05/reminders/) use the same discount calculation independently.

## Decisions for the shop

- Should eligibility depend on the original order total when feedback arrives, or on the next purchase when the customer redeems the reward? Should delivery and payment fees count towards any threshold?
- Which percentages and minimum spend are permitted? Should a random offer give each percentage an equal chance?
- Should the highest award apply automatically before older, lower awards? Should issued rewards expire, remain valid after new awards stop, or be suspended when an order is refunded?
- Which products should qualify for a feedback discount? Discounts cannot be combined. How should a fractional cent be allocated across items?

## Current local behaviour

Administrators can choose a fixed whole percentage from 1 to 99 or give several distinct values an equal chance. A minimum of €0 includes all delivered orders. A €12.50 minimum includes an order worth €10 in prints and €2.50 in fees. Eligibility is checked against the accepted total when a verified owner first responds. Positive and negative responses follow the same rule. The order can record only one response and outcome, even if an administrator later changes the offer.

The highest available reward on a verified account applies first, with older rewards first on a tie. A 10% award takes €1 off €10 of eligible prints. Delivery and payment fees stay unchanged. Any existing saving on the order, including a discount on one gallery item, excludes the entire order from another discount. The gallery offer itself requires separate integration and approval. The discount rounds once over eligible sales. Each line receives the difference between successive rounded running totals. A zero saving leaves the award available.

Checkout rechecks the winning award when accepting the order. One D1 transaction records the order, redeems the award, clears the cart and queues the two notification emails. A lost response can be retried using the original checkout revision. The receipt always shows the accepted saving. Switching off new awards preserves unused rewards with no expiry.

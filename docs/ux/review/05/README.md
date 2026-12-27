# Order email and private feedback

| Local mailbox  | Slovak · phone                         | English · desktop                    |
| -------------- | -------------------------------------- | ------------------------------------ |
| Confirmation   | [Pay on delivery](sk-confirmation.png) | [Bank transfer](en-confirmation.png) |
| Staff question | [Matný papier](sk-question.png)        | [Matte finish](en-question.png)      |
| Dispatch       | [Na ceste](sk-dispatch.png)            | [On the way](en-dispatch.png)        |
| Completion     | [Hodnotenie](sk-feedback.png)          | [Feedback](en-feedback.png)          |
| Receipt        | [Dobierka](sk-receipt.png)             | [Bank transfer](en-receipt.png)      |
| Order thread   | [Zákazník](sk-conversation.png)        | [Customer](en-conversation.png)      |
| Shop replies   | [Obsluha](sk-staff-thread.png)         | [Staff](en-staff-thread.png)         |
| Staff review   | [Overte odoslanie](sk-paused.png)      | [Check delivery](en-paused.png)      |

Dispatch shows the first three items and a count of the rest. [Five items at 320 px](sk-dispatch-long.png) · [English in dark mode](en-dispatch-long.png)

## Private order messages

A verified buyer can reply on the receipt. Staff see [web and email replies](sk-inbound.png) under the order and new messages in **Needs attention**. An answer resolves only replies visible when the page loaded. **Mark resolved** handles those replies without emailing the customer. Past customer-facing notes are included, with dates when recorded.

### Optional email replies

Resend receives mail for `pixea.sk`. All settings below belong in the production Worker runtime only. This feature needs no new subdomain, MX change, message import or extra permissions for the sending key.

1. Use the [single Resend webhook](#resend-webhook) and a dedicated Resend full-access `PIXEA_INBOUND_RESEND_KEY`. Verify signed delivery and unsigned rejection.
2. Set `PIXEA_SUPPORT_INBOXES` to exactly `info@pixea.sk` for staff access to new support mail. Unset, invalid or broader lists keep intake off. No other staff addresses are included.
3. Set `PIXEA_REPLY_DOMAIN` to `pixea.sk` to issue random private reply addresses. To stop issuing new addresses, unset only this value. Keep the receiving webhook, inbox setting and keys active so existing addresses continue to receive replies.

Incoming messages require a signed event, matching provider copy, one recipient and an authentication header reporting a DMARC pass. Treat all email as untrusted correspondence. A webhook signature verifies Resend, and mail headers alone cannot verify the buyer. An order requires both the issued address and the original checkout sender. No reply changes order status or payment.

### Support inbox

In **Orders → Messages**, the inbox is visible to admins with intake enabled. Messages to the shop inbox start separate conversations, even if a subject mentions an order. **Reply** locks the recipient and keeps the original subject and safe message references. Check the email before sending. **Mark resolved** handles messages through the last one shown without sending an email.

- Only plain text appears in a conversation. Check links, attachments, unsupported content or uncertain senders in Resend using the provider ID. Pixea retains only the ID and review timestamps for those messages. Order-related exceptions appear in **Needs attention**.
- A support reply joins an existing conversation only when it reaches the issued support address from the same contact. Other team addresses and mixed-recipient mail remain in Resend.
- **Sent** links support replies back to the conversation. The count on **Inbox** tracks unresolved conversations and items awaiting manual review.

[Slovak inbox](staff/sk-inbox.png) · [Slovak conversation](staff/sk-thread.png) · [English inbox](staff/en-inbox.png) · [English conversation](staff/en-thread.png)

## Staff messages

Search current and past orders from **Orders** with an exact order number, email or phone. The same search in **Messages** finds customer-facing sent emails. Search terms are submitted privately. Order numbers accept a leading `#`, and Slovak phone numbers accept local or international formatting.

Choose **New message** and enter one address or select a customer or order. Selecting an order locks the address to its buyer and adds the message to the private thread. Selecting an email address sends directly with replies to the shop inbox. Check the recipient, language and text before sending. The preview environment allows drafting only.

History shows recorded subjects and staff notes where available. Older entries may have only a status and time. A sent timestamp means provider acceptance. It does not confirm inbox delivery.

| View             | Slovak · phone                                                | English · desktop                        |
| ---------------- | ------------------------------------------------------------- | ---------------------------------------- |
| Find orders      | [Search](staff/sk-order-search.png)                           | [Search](staff/en-order-search.png)      |
| Pick a recipient | [Customer or order](staff/sk-picker.png)                      | [Customer or order](staff/en-picker.png) |
| Write            | [Message](staff/sk-composer.png)                              | [Message](staff/en-composer.png)         |
| Review           | [Order note](staff/sk-review.png)                             | [Order note](staff/en-review.png)        |
| Sent             | [History](staff/sk-sent.png) · [320 px](staff/sk-compact.png) | [History](staff/en-sent.png)             |
| Direct email     | [Light](staff/sk-direct-email.png)                            | [Dark](staff/en-direct-email.png)        |

### Resend webhook

Use one production endpoint for all [Resend email events](https://resend.com/docs/webhooks/event-types). Keep signing secrets, API keys and the mail origin out of builds and previews. Order and invoice links use the production Worker secret `PIXEA_MAIL_ORIGIN` set to `https://pixea.sk`.

1. Deploy the receiver. While the storefront is private, allow the exact path `/api/webhooks/resend` on `pixea.sk`. During cutover also keep `/api/order-replies` reachable.
2. Keep the existing signing secret in the production Worker. The new URL uses `PIXEA_INBOUND_WEBHOOK_SECRET` only while `PIXEA_RESEND_WEBHOOK_SECRET` is absent. For a new or rotated secret, set `PIXEA_RESEND_WEBHOOK_SECRET`. Once set, only that value works on the new URL. Verify that an unsigned POST returns 401.
3. In [Resend Webhooks](https://resend.com/webhooks), [edit the existing webhook](https://resend.com/docs/api-reference/webhooks/update-webhook). Change its URL to `https://pixea.sk/api/webhooks/resend`, keep `email.received` selected, add the other email events below and save. Leave separate tracking preferences unchanged.
4. Verify a successful signed delivery in Resend before removing the old public path. A [replay](https://resend.com/docs/webhooks/retries-and-replays) of a previously handled event should return 200 without repeating the action. Keep only the exact new path public. The old inbound handler accepts only incoming mail with its original secret. The legacy `/api/order-mail` route stays private and requires its own distinct `PIXEA_SENT_WEBHOOK_SECRET`.

| Events | Pixea behavior |
| --- | --- |
| `email.received` | Check the recipient, then fetch the provider copy for incoming mail. Missing receiving credentials return 503 for retry. A reply can never confirm an outbound message. |
| `email.sent` | Confirm provider acceptance of a matching pending message and release the next one. |
| `email.delivered`, `email.delivery_delayed`, `email.opened`, `email.clicked`, `email.complained`, `email.bounced` | Recover the same acceptance if the original event was missed. A delay or bounce still means Resend accepted the send. Pixea records no tracking data or delivery verdict. |
| `email.failed`, `email.scheduled`, `email.suppressed` and other event types | Acknowledge with 200 and leave the queue unchanged. |

Pixea saves the provider ID only when the unique random `pixea` tag, sender, single recipient and subject match one pending message. A replay cannot release a second message. Outgoing events work without the receiving key. No raw webhook payload is stored.

Check failures, suppressions, bounces and delivery details in [Resend Emails](https://resend.com/emails). Pixea keeps pending sends visible for staff review when acceptance is uncertain. Failed, scheduled and suppressed events leave those entries pending and never trigger a resend. Check the recipient, subject and time before making a manual decision.

### Checking a pending email

Opening a pending message with a previous send attempt also checks Resend automatically when `PIXEA_INBOUND_RESEND_KEY` is configured. This works without outgoing webhook events. Pixea checks the [newest 100 sends](https://resend.com/docs/api-reference/emails/list-emails) and [retrieves](https://resend.com/docs/api-reference/emails/retrieve-email) up to three matching candidates to verify their tags and acceptance. Older, ambiguous or untagged messages can require manual review. This check does not import historical mail.

## Reviewing a paused email

Find **Pending emails** on the order or under **Messages** for direct emails. Customer and shop messages wait in separate queues. Retry uses the original message and key while the provider still remembers the key. An uncertain attempt pauses that queue two minutes before the 24-hour limit. Older saved messages without a reliable first attempt time also require review.

Check Resend using the order reference, recipient, time in Bratislava and message ID (the idempotency key). Check every attempt, including any earlier timeout.

- Choose **Accepted** if the provider accepted any attempt. Confirm to advance the queue without resending that message. A bounce also counts as accepted.
- Choose **Rejected** only if the provider confirms every attempt was rejected. Confirm to prepare and send a fresh copy.
- If the evidence is incomplete, leave the email paused. A later error or a missing log entry alone cannot establish that the earlier request failed.

The remaining queued emails resume on confirmation. The order and payment stay unchanged.

## Reproduce locally

After the local build and browser setup, run the following from the repository root. The screenshots use disposable orders and a local mail sink.

```sh
node --test --test-concurrency=1 tests/outbox.test.mjs tests/order-replies.test.mjs tests/staff-messages.test.mjs tests/retention.test.mjs tests/preview-retention.test.mjs
MESSAGE_SHOTS=docs/ux/review/05 node --test browser/messages.mjs
MESSAGE_SHOTS=docs/ux/review/05/staff node --test browser/mailbox.mjs browser/support-inbox.mjs
```

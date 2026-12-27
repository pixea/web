# Order email and private feedback

| Local mailbox  | Slovak · phone                         | English · desktop                    |
| -------------- | -------------------------------------- | ------------------------------------ |
| Confirmation   | [Pay on delivery](sk-confirmation.png) | [Bank transfer](en-confirmation.png) |
| Staff question | [Matný papier](sk-question.png)        | [Matte finish](en-question.png)      |
| Dispatch       | [Na ceste](sk-dispatch.png)            | [On the way](en-dispatch.png)        |
| Completion     | [Hodnotenie](sk-feedback.png)          | [Feedback](en-feedback.png)          |
| Receipt        | [Dobierka](sk-receipt.png)             | [Bank transfer](en-receipt.png)      |
| Staff review   | [Overte odoslanie](sk-paused.png)      | [Check delivery](en-paused.png)      |

Dispatch shows the first three items and a count of the rest. [Five items at 320 px](sk-dispatch-long.png) · [English in dark mode](en-dispatch-long.png)

## Reviewing a paused email

Open the order and find **Pending emails**. Customer and shop messages wait in separate queues. Retry uses the original message and key while the provider still remembers the key. An uncertain attempt pauses that queue two minutes before the 24-hour limit. Older saved messages without a reliable first attempt time also require review.

Check Resend using the order reference, recipient, time in Bratislava and message ID (the idempotency key). Check every attempt, including any earlier timeout.

- Choose **Accepted** if the provider accepted any attempt. Confirm to advance the queue without resending that message. A bounce also counts as accepted.
- Choose **Rejected** only if the provider confirms every attempt was rejected. Confirm to prepare and send a fresh copy.
- If the evidence is incomplete, leave the email paused. A later error or a missing log entry alone cannot establish that the earlier request failed.

The remaining queued emails resume on confirmation. The order and payment stay unchanged.

## Reproduce locally

After the local build and browser setup, run the following from the repository root. The screenshots use disposable orders and a local mail sink.

```sh
node --test --test-concurrency=1 tests/outbox.test.mjs tests/retention.test.mjs tests/preview-retention.test.mjs
MESSAGE_SHOTS=docs/ux/review/05 node --test browser/messages.mjs
```

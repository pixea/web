# Pixea review evidence

These are captures of the application and test messages using synthetic customers and orders. Never pay a QR in a screenshot. The [release checklist](../../release-checks.md) covers shop decisions, operational checks and recovery.

| Area | Inspect | Expected behaviour |
| --- | --- | --- |
| Storefront | [Contact](contact/) | Use the same phone number and address as the order emails |
| Editor | [Photo first](02/instructions/sk-start.png) · [Description](02/instructions/sk-privacy.png) · [Delivery](02/instructions/sk-delivery.png) | Choose photos, describe the job or edit manually, review the price and go to delivery |
| Accounts | [Sign-in](03/google-sk320-dark.png) · [Expired link](03/order-links/sk-391-light.png) · [History](03/history-sk-dark.png) | Email comes first. Archived orders keep their details |
| Checkout | [Offline](04/recovery/sk-offline.png) · [Unsent](04/recovery/sk-unsent.png) · [Accepted](04/recovery/sk-reopened.png) | Check for a receipt without placing another order |
| Messages | [Dispatch](05/sk-dispatch.png) · [Feedback](05/sk-feedback.png) · [Recovery procedure](05/README.md) | Show one clear next step. Pause uncertain sends before the retry window ends |
| Print team | [Queue](06/stage-390.png) · [Crop](06/mobile-02-crop-sk.png) · [Changes](06/desktop-03-comparison-en.png) | Keep the accepted print job separate from proposed changes |
| Transfers | [Waiting](07/sk-bank-dark.png) · [Paid](07/sk-bank-paid.png) | Refresh an open receipt after a recorded payment or cancellation |
| Costs | [Settings](08/settings-sk-320.png) · [Incomplete usage](08/usage-partial-section-390.png) · [Report](08/missing-costs-1280.png) | Distinguish missing costs from zero and keep totals across filtered pages |
| Accounting | [Invoice sample](09/business.png) · [Reconciliation](09/reconciliation.png) | Trace a sample advance, payment, credit and refund across two months |
| Galleries | [Selection](10/print-390.png) · [Invitation](10/share.png) · [Studio](10/studio.png) | Keep free downloads available alongside optional prints |

## Reproducing the evidence

Run the [local rehearsal](../../../browser/README.md#rehearse-locally) with the built Worker and disposable storage. The browser cases provide the assertions for these states. Use [the full gallery test](../../private-galleries.md) separately for large ZIPs. [Accounting fixtures](../../accounting-fixtures.md) and [the local MCP checks](../../../mcp/README.md) require no live credentials.

Approvals for prices, policy text, payment services and communications remain with the shop. Test fixtures never establish authority to send real invoices, reminders or payments.

# Account roles

In **Users**, open an account and choose **Roles**. Every account can shop. A verified account can hold either or both additional roles.

| Role         | Web permissions                         | MCP connection |
| ------------ | --------------------------------------- | -------------- |
| Customer     | Shop, order and open invitations        | Customer       |
| Photographer | Manage the owner's studio and galleries | Professionals  |
| Admin        | Manage the shop, orders and accounts    | Back Office    |

Back Office uses the same save operation as the form. Read the current profile with `users` and send its `updated` value and the whole list to `save_user`. For both roles, send `["customer","photographer","admin"]`. Removing a role revokes the corresponding MCP grant. Removing Photographer also invalidates shared links while preserving the studio and its photos. Reassigning the role requires new links and authorization.

## Upgrading an existing database

1. Verify the target, take a D1 recovery bookmark and apply the additive migration `0025_account_roles_studio_identity.sql`. Keep role edits on the version that writes `user.roles` during the transition.
2. Before deploying the roles-only Worker, run [the account backfill](../scripts/backfill-account-roles.sql) against that database. Only rows with null roles are converted. An existing admin keeps Admin. An enabled photographer keeps Photographer. A dormant studio grants nothing. Explicit role lists always win on retries.
3. Verify that `SELECT count(*) FROM user WHERE roles IS NULL` returns zero, compare counts for each previous role combination against the migrated accounts and check D1 integrity and foreign keys. New databases have no accounts to convert.
4. Deploy the Worker and run the preview role checks. For a rollback, use a Worker that reads the role list. The legacy columns are historical data and no longer track changes.

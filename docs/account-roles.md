# Account roles

In **Users**, open an account and choose **Roles**. Every account can shop. A verified account can hold either or both additional roles.

| Role | Web permissions | MCP connection |
| --- | --- | --- |
| Customer | Shop, order and open invitations | Customer |
| Photographer | Manage the owner's studio and galleries | Studio |
| Admin | Manage the shop, orders and accounts | Admin |

Admin uses the same save operation as the form. Read the current profile with `users` and send its `updated` value and the whole list to `save_user`. For both roles, send `["customer","photographer","admin"]`. Removing a role revokes the corresponding MCP grant. Removing Photographer also invalidates shared links while preserving the studio and its photos. Reassigning the role requires new links and authorization.

## Studio profiles

Saving Photographer creates a studio profile if needed. The profile stores branding and owns the galleries. Access requires a verified email and an explicit Photographer assignment in `user.roles`. An existing profile alone grants no permissions.

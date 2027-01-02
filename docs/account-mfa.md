# Two-step verification

Open **Account → Two-step verification** on the main shop origin. Email codes and Google remain the first sign-in step. Passkeys work as a second step and require local user verification on the authenticator. Authenticator apps use a standard QR code or setup key. More than one passkey can be registered.

- Admin accounts must enroll a passkey or an authenticator app. Add a second method before changing devices. The app prevents removal of the last required method.
- Other accounts can opt in to passkeys and authenticator apps.
- A first enrollment returns eight single-use recovery codes. Store them outside the sign-in device. Replacing the list invalidates all unused codes. With a lost device, sign in, choose **Recovery code**, then register a replacement and remove the old method. No email-only reset is provided. If all methods and codes are lost, require separate operator identity verification and a controlled recovery procedure.
- Start setup within ten minutes of sign-in. Changes require a recent proof. Replacing recovery codes or changing methods signs out other sessions and disconnects linked apps. Recovery also signs out other sessions and revokes existing grants. The user can reconnect through normal OAuth consent.
- Admin browser sessions and grants issued without a qualifying second step cannot authorize an admin after rollout. Existing sign-ins with no first-step timestamp must sign out and back in. The MFA API is limited to the browser on the main shop origin. Do not send codes to tools, operators or a chat client.

## Release sequence

1. Confirm migration order against current main. Apply the reviewed additive D1 migration `0028_account_mfa.sql` after 0027, first to an isolated local database and then through the separate coordinated migration process for each environment. Check the recovery bookmark, schema, foreign keys and journal. The deployment script deliberately stops on a pending manual migration. All branch previews share one preview database.
2. Before anyone enrolls, set a stable, independent random secret of at least 32 bytes as `PIXEA_MFA_SECRET` on each environment. Keep a recoverable copy outside D1. Without it the application derives its keys from `AUTH_SECRET`. Changing either active key without migrating encrypted factors and recovery digests can lock out users. Never share production secrets with preview builds. TOTP setup and in-progress challenges use authenticated encryption. Recovery codes are stored as keyed digests.
3. Keep the storefront access gate enabled. Arrange an attended enrollment window for at least two independently verified administrators. Confirm that each can sign in on a second device and use a separate backup. Test cancellation, recovery, removal, promotion and disconnection before opening access. Prefer passkeys. Do not use shared admin accounts.
4. If rollout fails, restrict access at the edge before reverting code. A previous Worker may ignore MFA. Keep the additive schema, factors and key intact, review outstanding sessions and OAuth grants, then verify both enrollment and recovery before reopening. Avoid running older branch previews against accounts used to test enforcement.

## Local verification

Use Node 24, `npm ci`, `npm run lint`, `npm run cf:check` and `npm run test:cloudflare`. Run `node --test --test-concurrency=1 browser/mfa.mjs browser/google.mjs` with Chromium available. Run `PIXEA_MCP_BROWSER=1 node --test mcp/remote.test.mjs` to check authorization and refresh. Tests use disposable D1, generated credentials, a virtual authenticator and a local email sink. They never require a paid provider.

The WebAuthn packages use npm aliases so the application can use the current SimpleWebAuthn API independently of the older optional peer dependencies of the Auth.js WebAuthn provider. The latter is not enabled.

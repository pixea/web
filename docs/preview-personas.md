# Testing Pixea on dev.pixea.sk

Sign in through Cloudflare Access, then use a verified Pixea preview admin
account. Reload the page after signing in. Check the email and Admin badge
at /en/auth?tab=account. The Users list at /en/users shows preview accounts only.
For the first admin, follow the verified user ID procedure in infra/README.md.
A production account grants no preview rights.

Open **DEV** at the bottom left. Switching reloads the document and changes
the identity for this browser across tabs. Finish edits first. Use **My account**
to return to your original admin account. Sign out from there when done.

- **Professional** opens My galleries with a sample gallery and two photos.
- **Gallery client** opens that gallery through its invitation. To test a
  different gallery, copy its invitation as Professional and open it after
  switching to Gallery client. Revoked or expired invitations stay invalid.
- **Customer** opens order history. Place a preview order using the storefront
  to see it here and under Admin. Use synthetic contact details only.
- **Admin** opens the shared preview order queue with staff permissions.
- **Guest** opens the signed-out storefront. Switching clears temporary cart
  and gallery access cookies. Guest carts do not follow the user.
- **Sample checkout** opens the existing design sandbox. Choose Fill with
  a sample order. This demo does not submit an order to the shared queue.

The four accounts are created on demand, scoped to the tester. Their data
persists in preview storage. **Start with fresh test data** selects a new set
for this browser session without deleting old records. After signing out and
back in the original set is used. Other preview admins can see test records.

Only the persistent preview entry point imports the toolbar and session
adapter. Feature previews and production use different entry points.
The adapter checks the HTTPS origin, preview environment and existing
verified admin session. It signs the selection for that session and supplies
the synthetic session internally. There is no role change to the tester's
account. No additional credentials or migrations are required.

After npm run cf:check, run node --test tests/personas.test.mjs to check
the Worker imports, runtime guards and account isolation.

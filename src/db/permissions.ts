// Match the same explicit assignments as can(). The Google account-link
// guard must also identify an unverified admin before permitting sign-in.
export const adminAssigned = `EXISTS (
  SELECT 1 FROM json_each(user.roles) WHERE json_type(user.roles)='array' AND value='admin'
)`;

export const adminAccess = `(user.emailVerified IS NOT NULL AND ${adminAssigned})`;

export const studioOwner = `owner.emailVerified IS NOT NULL AND EXISTS (
  SELECT 1 FROM json_each(owner.roles) WHERE json_type(owner.roles)='array' AND value='photographer'
)`;

export const studioAccess = `EXISTS (
  SELECT 1 FROM user owner WHERE owner.id=p.userId AND ${studioOwner}
)`;

// Use the same verified login when listing users, showing setup and granting access.
export const mcpMember = `EXISTS (
  SELECT 1 FROM mcpBeta b WHERE b.userId=user.id AND b.email=user.email
  AND user.emailVerified IS NOT NULL
)`;

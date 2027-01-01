// Predicates for raw D1 statements. Use the user table directly for admin
// and alias photographer as p for studio. Null ACLs predate the rollout.
export const adminAccess = `(CASE WHEN user.roles IS NULL THEN user.role='admin'
  ELSE EXISTS (SELECT 1 FROM json_each(user.roles) WHERE value='admin') END)`;

export const studioAccess = `EXISTS (
  SELECT 1 FROM user owner WHERE owner.id=p.userId AND owner.emailVerified IS NOT NULL
  AND CASE WHEN owner.roles IS NULL THEN p.enabled
    ELSE EXISTS (SELECT 1 FROM json_each(owner.roles) WHERE value='photographer') END
)`;

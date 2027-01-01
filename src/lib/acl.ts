export const accountRoles = ["customer", "photographer", "admin"] as const;
export type AccountRole = (typeof accountRoles)[number];

// Customer capabilities belong to every account. Neither elevated role
// implies the other. Null roles identify records from before the ACL rollout.
export function assignedRoles(
  roles: AccountRole[] | null | undefined,
  legacyRole?: string,
  legacyStudio = false,
) {
  return accountRoles.filter(
    (role) =>
      role === "customer" ||
      (roles != null
        ? roles.includes(role)
        : role === "admin"
          ? legacyRole === "admin"
          : legacyStudio),
  );
}

type Principal = { roles?: AccountRole[]; verified: boolean };
const permissions = {
  backOffice: "admin",
  manageGalleries: "photographer",
} as const;

export function can<T extends Principal>(
  user: T | null | undefined,
  permission: keyof typeof permissions,
): user is T & { roles: AccountRole[] } {
  return (
    !!user?.roles?.includes(permissions[permission]) &&
    (permission !== "manageGalleries" || user.verified)
  );
}

export const accountRoles = ["customer", "photographer", "admin"] as const;
export type AccountRole = (typeof accountRoles)[number];

// Every account can shop. Only explicit role assignments confer other access.
export function assignedRoles(roles?: readonly AccountRole[] | null) {
  return accountRoles.filter(
    (role) =>
      role === "customer" || (Array.isArray(roles) && roles.includes(role)),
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
    user?.verified === true && !!user.roles?.includes(permissions[permission])
  );
}

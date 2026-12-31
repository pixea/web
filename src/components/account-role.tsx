import { Badge } from "@radix-ui/themes";
import { useTranslations } from "next-intl";

export type AccountRole = "admin" | "photographer" | "customer";

/** Photographer access is a separate switch, so staff can have it too. */
export function accountRoles(role?: string, photographer = false) {
  const roles: AccountRole[] = role === "admin" ? ["admin"] : [];
  if (photographer) roles.push("photographer");
  return roles.length ? roles : (["customer"] as AccountRole[]);
}

export function RoleBadges({
  roles,
  className,
}: {
  roles: AccountRole[];
  className?: string;
}) {
  return roles.map((role) => (
    <RoleBadge key={role} role={role} className={className} />
  ));
}

function RoleBadge({
  role,
  className = "",
}: {
  role: AccountRole;
  className?: string;
}) {
  const t = useTranslations("Header.role");
  return (
    <Badge
      color={
        role === "admin" ? "yellow" : role === "photographer" ? "blue" : "gray"
      }
      radius="full"
      className={"shrink-0 !tracking-normal " + className}
    >
      {t(role)}
    </Badge>
  );
}

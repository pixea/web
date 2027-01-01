import { Badge } from "@radix-ui/themes";
import { useTranslations } from "next-intl";

import type { AccountRole } from "@/lib/acl";
export type { AccountRole } from "@/lib/acl";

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

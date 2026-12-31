import { Badge } from "@radix-ui/themes";
import { useTranslations } from "next-intl";

export type AccountRole = "admin" | "photographer" | "customer";

/** Photographer access is a separate switch; staff stay staff either way. */
export function accountRole(role?: string, photographer = false): AccountRole {
  if (role === "admin") return "admin";
  return photographer ? "photographer" : "customer";
}

export function RoleBadge({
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

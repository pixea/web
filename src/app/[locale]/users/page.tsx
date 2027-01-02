import { Action, PageHeading } from "@/components/workspace-ui";
import { can } from "@/lib/acl";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { Link } from "@/i18n/navigation";
import {
  customerList,
  groups,
  inGroup,
  quietDays,
  type Group,
} from "@/shop/customers";
import AddCustomer from "./add";
import UsersTable from "./table";

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string }>;
}) {
  const locale = await getLocale();
  if (!can((await auth())?.user, "backOffice"))
    redirect(`/auth?redirect=${encodeURIComponent(`/${locale}/users`)}`);
  const sk = locale === "sk";
  const t = await getTranslations("Users");
  const { group: asked } = await searchParams;
  const group: Group = groups.find((value) => value === asked) ?? "all";
  const customers = await customerList(getDb().$client);
  const names: Record<Group, string> = sk
    ? {
        all: "Všetci",
        pro: "Fotografi",
        returning: "Vracajúci sa",
        quiet: "Dlho neobjednali",
        team: "Tím",
      }
    : {
        all: "All",
        pro: "Photographers",
        returning: "Returning",
        quiet: "Quiet",
        team: "Team",
      };
  return (
    <Container className="w-full" mt="5">
      <PageHeading title={t("title")}>
        <Action asChild>
          <a
            href={
              "/api/staff/customers?" + new URLSearchParams({ group, locale })
            }
            download
          >
            {sk ? "Exportovať" : "Export"}
          </a>
        </Action>
        <AddCustomer sk={sk} />
      </PageHeading>
      <nav aria-label={sk ? "Skupiny" : "Groups"} className="tabs mt-4">
        {groups.map((value) => (
          <Link
            key={value}
            prefetch={false}
            href={{
              pathname: "/users",
              query: value === "all" ? {} : { group: value },
            }}
            aria-current={value === group ? "page" : undefined}
          >
            {names[value]}{" "}
            {customers.filter((item) => inGroup(item, value)).length}
          </Link>
        ))}
      </nav>
      {group === "quiet" && (
        <p className="mt-4 text-[var(--muted)]">
          {sk
            ? `Posledná objednávka je staršia ako ${quietDays} dní.`
            : `Their last order is over ${quietDays} days old.`}
        </p>
      )}
      <UsersTable
        key={group}
        users={customers.filter((item) => inGroup(item, group))}
      />
    </Container>
  );
}

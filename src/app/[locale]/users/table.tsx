"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Action, Status } from "@/components/workspace-ui";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { money } from "@/shop/copy";
import type { Customer } from "@/shop/customers";

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export default function UsersTable({ users }: { users: Customer[] }) {
  const locale = useLocale() as Locales;
  const sk = locale === "sk";
  const t = useTranslations("Users");
  const records = useTranslations("Records");
  const role = useTranslations("Header.role");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(50);
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Europe/Bratislava",
  });
  const roles = (user: Customer) =>
    user.roles
      // Everybody is a customer, so only the rest is worth saying.
      .filter((key) => key !== "customer" || user.roles.length === 1)
      .map((key) => role(key))
      .concat(user.mcpBeta ? t("beta") : [])
      .join(" · ");
  const term = fold(query.trim());
  const matches = term
    ? users.filter((user) =>
        fold(
          [user.name, user.email, user.company, roles(user)].join(" "),
        ).includes(term),
      )
    : users;
  const cell = "sm:py-3.5 sm:pr-4";
  return (
    <div className="my-5">
      <input
        type="search"
        className="input max-w-sm"
        value={query}
        onChange={({ target }) => setQuery(target.value)}
        placeholder={sk ? "Meno, e-mail alebo firma" : "Name, email or company"}
        aria-label={records("search")}
      />
      {matches.length ? (
        <table className="mt-4 w-full text-left text-[0.9375rem]">
          <thead className="sr-only text-sm text-[var(--muted)] sm:not-sr-only">
            <tr className="border-b border-[var(--line)] [&>th]:py-2.5 [&>th]:pr-4 [&>th]:font-medium">
              <th scope="col">{sk ? "Zákazník" : "Customer"}</th>
              <th scope="col">{t("role")}</th>
              <th scope="col" className="text-right">
                {sk ? "Objednávky" : "Orders"}
              </th>
              <th scope="col" className="text-right">
                {sk ? "Zaplatil spolu" : "Paid in total"}
              </th>
              <th scope="col">{sk ? "Naposledy" : "Last order"}</th>
              <th scope="col">
                <span className="sr-only">{t("actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {matches.slice(0, shown).map((user) => (
              <tr
                key={user.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 border-b border-[var(--line)] py-4 sm:table-row"
              >
                <td className={cell + " [overflow-wrap:anywhere]"}>
                  <Link
                    prefetch={false}
                    className="text-link font-semibold"
                    href={{ pathname: "/users/[id]", params: { id: user.id } }}
                  >
                    {user.name || user.email || user.id}
                  </Link>
                  {[user.name && user.email, user.company]
                    .filter(Boolean)
                    .map((line) => (
                      <span
                        key={line}
                        className="block text-sm text-[var(--muted)]"
                      >
                        {line}
                      </span>
                    ))}
                </td>
                <td className={cell + " max-sm:col-span-2 max-sm:row-start-2"}>
                  <Status tone={user.roles.length > 1 ? "info" : "quiet"}>
                    {roles(user)}
                  </Status>
                  {!user.verified && (
                    <span className="block text-sm text-[var(--muted)]">
                      {t("unverified")}
                    </span>
                  )}
                </td>
                <td
                  className={
                    cell +
                    " tabular-nums max-sm:col-span-2 max-sm:row-start-3 sm:text-right"
                  }
                >
                  <span className="sm:hidden">
                    {sk ? "Objednávky: " : "Orders: "}
                  </span>
                  {user.orders}
                </td>
                <td
                  className={
                    cell +
                    " whitespace-nowrap text-right font-semibold tabular-nums max-sm:col-start-2 max-sm:row-start-1"
                  }
                >
                  {user.orders > 0 && money(user.paid, locale)}
                </td>
                <td className={cell + " whitespace-nowrap max-sm:self-center"}>
                  {user.last ? (
                    <time dateTime={user.last}>
                      {date.format(new Date(user.last))}
                    </time>
                  ) : (
                    <span className="text-[var(--muted)]">
                      {sk ? "Zatiaľ nič" : "Nothing yet"}
                    </span>
                  )}
                </td>
                <td className="text-right sm:py-3.5">
                  {user.email && (
                    <Action asChild>
                      <Link
                        prefetch={false}
                        href={{
                          pathname: "/orders/messages",
                          query: { write: "1", to: user.id },
                        }}
                      >
                        {sk ? "Napísať" : "Write"}
                        <span className="sr-only">
                          {" "}
                          {user.name || user.email}
                        </span>
                      </Link>
                    </Action>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p role="status" className="my-8 text-[var(--muted)]">
          {records(term ? "noMatches" : "empty")}
        </p>
      )}
      {matches.length > shown && (
        <div className="mt-5 flex justify-center">
          <Action type="button" onClick={() => setShown(shown + 100)}>
            {sk ? "Zobraziť ďalších" : "Show more"}
          </Action>
        </div>
      )}
    </div>
  );
}

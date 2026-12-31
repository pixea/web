"use client";
import { useState, useTransition, type ReactNode } from "react";
import {
  MagnifyingGlassIcon,
  ChevronRightIcon,
} from "@heroicons/react/24/outline";
import { Button, TextField } from "@radix-ui/themes";
import { Link } from "@/i18n/navigation";
import type { Locales } from "@/i18n/locales";
import { EMAIL, whole } from "@/shop/contact";
import { copy } from "@/shop/copy";
import type { Match } from "@/shop/order-lookup";
import { findOrders } from "@/shop/search-orders";

export type Recipient = { email: string; locale: Locales; order?: Match };

export function SearchBox({
  sk,
  value,
  run,
  busy,
  allowAddress = false,
}: {
  sk: boolean;
  value: string;
  run: (input: string) => void;
  busy: boolean;
  allowAddress?: boolean;
}) {
  const label = allowAddress
    ? sk
      ? "E-mail, číslo objednávky alebo telefón"
      : "Email, order number or phone"
    : sk
      ? "Číslo objednávky, e-mail alebo telefón"
      : "Order number, email or phone";
  return (
    <form
      method="post"
      role="search"
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          String(new FormData(e.currentTarget).get("query") ?? "")
            .trim()
            .toLowerCase(),
        );
      }}
    >
      <TextField.Root
        key={value}
        className="min-w-0 flex-1"
        name="query"
        type="search"
        size="3"
        maxLength={254}
        aria-label={label}
        placeholder={
          sk ? "E-mail, telefón, objednávka" : "Email, phone, order no."
        }
        autoComplete="off"
        defaultValue={value}
        onChange={(e) => {
          if (!e.target.value && value) run("");
        }}
      />
      <Button size="3" variant="soft" type="submit" loading={busy}>
        <MagnifyingGlassIcon className="size-5" />
        <span className="max-sm:sr-only">{sk ? "Hľadať" : "Search"}</span>
      </Button>
    </form>
  );
}

export default function OrderSearch({
  locale,
  children,
  recent = [],
  pick,
}: {
  locale: Locales;
  children?: ReactNode;
  recent?: Match[];
  pick?: (r: Recipient) => void;
}) {
  const sk = locale === "sk";
  const [results, setResults] = useState({ query: "", rows: recent, page: 0 });
  const [busy, start] = useTransition();
  const { query, rows, page } = results;
  const address = whole(EMAIL).test(query);
  const search = (q: string, n = 0) =>
    start(async () => {
      const found = q ? await findOrders(q, n) : recent;
      setResults({ query: q, rows: found, page: n });
    });
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Europe/Bratislava",
  });
  return (
    <>
      <div className="mt-4">
        <SearchBox
          sk={sk}
          value={query}
          run={search}
          busy={busy}
          allowAddress={!!pick}
        />
      </div>
      {!query && !pick ? (
        children
      ) : (
        <div className="mt-4">
          {pick && address && !rows.length && (
            <Button
              className="max-w-full"
              variant="soft"
              type="button"
              onClick={() => pick({ email: query, locale })}
            >
              {sk ? "Napísať na" : "Write to"}{" "}
              <span className="truncate">{query}</span>
            </Button>
          )}
          <p className="mt-3 text-sm text-gray-11" role="status">
            {rows.length ? (
              pick ? (
                <span className="flex items-center justify-between">
                  <span>{sk ? "Zákazník" : "Customer"}</span>
                  <span>{sk ? "Objednávka" : "Order"}</span>
                </span>
              ) : sk ? (
                "Nevybavené aj história"
              ) : (
                "Pending and past orders"
              )
            ) : pick && query.includes("@") ? (
              address ? null : sk ? (
                "Zadajte jednu platnú e-mailovú adresu."
              ) : (
                "Enter one valid email address."
              )
            ) : sk ? (
              "Nenašli sme žiadnu objednávku."
            ) : (
              "No orders found."
            )}
          </p>
          <ol className="divide-y divide-gray-6">
            {rows.slice(0, 10).map((row) => {
              const { reference, email, created, id, cancelledAt, status } =
                row;
              const state = cancelledAt
                ? sk
                  ? "Zrušená"
                  : "Cancelled"
                : copy[locale].status[status];
              const target = { email, locale: row.locale };
              return (
                <li key={id}>
                  {pick ? (
                    <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 text-sm font-medium text-blue-11">
                      <button
                        type="button"
                        className="min-h-11 text-left hover:underline [overflow-wrap:anywhere]"
                        onClick={() => pick(target)}
                      >
                        {email}
                      </button>
                      {!cancelledAt && (
                        <button
                          type="button"
                          className="grid gap-0.5 py-2 text-right hover:underline"
                          onClick={() => pick({ ...target, order: row })}
                        >
                          #{reference}
                          <span className="text-xs font-normal text-gray-11">
                            {date.format(new Date(created))}
                          </span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <Link
                      href={{ pathname: "/orders/[id]", params: { id } }}
                      prefetch={false}
                      className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-1 py-3 hover:bg-blue-2 sm:grid-cols-[8rem_1fr_auto_auto]"
                    >
                      <strong className="text-blue-11">#{reference}</strong>
                      <span className="col-span-2 row-start-2 text-sm [overflow-wrap:anywhere] sm:col-span-1 sm:row-auto">
                        {email}
                      </span>
                      <span className="text-right text-sm">
                        {state}
                        <time
                          dateTime={created}
                          className="block text-xs text-gray-11"
                        >
                          {date.format(new Date(created))}
                        </time>
                      </span>
                      <ChevronRightIcon className="size-4" />
                    </Link>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="flex justify-between gap-3 pt-2">
            {page > 0 && (
              <Button
                variant="ghost"
                type="button"
                onClick={() => search(query, page - 1)}
              >
                {sk ? "Predchádzajúce" : "Previous"}
              </Button>
            )}
            {query && (
              <Button variant="ghost" type="button" onClick={() => search("")}>
                {sk ? "Zrušiť hľadanie" : "Clear search"}
              </Button>
            )}
            {rows.length > 10 && (
              <Button
                variant="ghost"
                type="button"
                onClick={() => search(query, page + 1)}
              >
                {sk ? "Ďalšie" : "Next"}
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

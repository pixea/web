"use client";

import { useState, type ReactNode } from "react";
import { AlertDialog, Button, IconButton, TextField } from "@radix-ui/themes";
import {
  MagnifyingGlassIcon,
  PencilIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export function Records<T extends { id: string }>({
  items,
  search,
  columns,
  children,
}: {
  items: T[];
  search: (item: T) => string;
  columns: string[];
  children: (item: T) => ReactNode;
}) {
  const t = useTranslations("Records");
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const matches = term
    ? items.filter((item) => search(item).toLowerCase().includes(term))
    : items;

  return (
    <div className="mt-6">
      <TextField.Root
        type="search"
        size="3"
        className="max-w-sm"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("search")}
        aria-label={t("search")}
      >
        <TextField.Slot>
          <MagnifyingGlassIcon className="size-5" />
        </TextField.Slot>
      </TextField.Root>
      {matches.length ? (
        <table className="mt-4 w-full table-fixed text-left text-sm">
          <thead className="sr-only text-gray-11 sm:not-sr-only">
            <tr className="border-b border-gray-6">
              {columns.map((title) => (
                <th
                  scope="col"
                  key={title}
                  className="py-3 font-medium first:w-1/3 last:text-right"
                >
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matches.map((item) => (
              <tr
                key={item.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-gray-6 py-5 sm:table-row sm:[&>td]:py-4 sm:[&>td:not(:last-child)]:pr-3"
              >
                {children(item)}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p role="status" className="my-8 text-gray-11">
          {term ? t("noMatches") : t("empty")}
        </p>
      )}
    </div>
  );
}

export function RecordDates({
  created,
  updated,
}: {
  created: string;
  updated: string;
}) {
  const t = useTranslations("Records");
  const locale = useLocale();
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Europe/Bratislava",
  });
  const format = (value: string) =>
    Number.isFinite(Date.parse(value)) ? date.format(new Date(value)) : "";
  const first = format(created);
  const last = format(updated);
  return (
    <td className="min-w-0 text-sm text-gray-11">
      {last && (
        <time dateTime={updated} className="block text-gray-12">
          <span className="sm:sr-only">{t("updated")} </span>
          {last}
        </time>
      )}
      {first && first !== last && (
        <time dateTime={created}>
          {t("created")} {first}
        </time>
      )}
    </td>
  );
}

export function RecordActions({
  href,
  name,
  remove,
  pending,
}: {
  href: { pathname: "/products/[id]" | "/users/[id]"; params: { id: string } };
  name: string;
  remove: (formData: FormData) => void;
  pending: boolean;
}) {
  const t = useTranslations("Records");
  return (
    <td>
      <div className="flex items-center justify-end gap-1">
        <Button size={{ initial: "3", sm: "2" }} variant="soft" asChild>
          <Link href={href} prefetch={false}>
            <PencilIcon className="size-4" /> {t("edit")}
          </Link>
        </Button>
        <AlertDialog.Root>
          <AlertDialog.Trigger>
            <IconButton
              size={{ initial: "3", sm: "2" }}
              variant="ghost"
              color="gray"
              className="!m-0 hover:!text-red-12"
              aria-label={t("delete")}
              title={t("delete")}
              disabled={pending}
            >
              <TrashIcon className="size-[18px]" />
            </IconButton>
          </AlertDialog.Trigger>
          <AlertDialog.Content maxWidth="400px">
            <AlertDialog.Title className="break-words">
              {t("confirm", { name })}
            </AlertDialog.Title>
            <AlertDialog.Description>{t("permanent")}</AlertDialog.Description>
            <form action={remove} className="mt-6 flex justify-end gap-3">
              <input type="hidden" name="id" value={href.params.id} />
              <AlertDialog.Cancel>
                <Button type="button" color="gray" variant="soft">
                  {t("cancel")}
                </Button>
              </AlertDialog.Cancel>
              <Button type="submit" color="red" highContrast loading={pending}>
                {t("delete")}
              </Button>
            </form>
          </AlertDialog.Content>
        </AlertDialog.Root>
      </div>
    </td>
  );
}

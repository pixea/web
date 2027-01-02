"use client";

import {
  EnvelopeIcon,
  MagnifyingGlassIcon,
  PencilSquareIcon,
  PhotoIcon,
  Squares2X2Icon,
  UserIcon,
  ArrowRightIcon,
} from "@heroicons/react/24/outline";
import { Dialog } from "@radix-ui/themes";
import { useLocale } from "next-intl";
import Image from "next/image";
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
} from "react";
import { texts } from "@/app/[locale]/settings/texts";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { copy } from "@/shop/copy";
import type { Found } from "@/shop/staff-search";

type Href = ComponentProps<typeof Link>["href"];
type Option = {
  key: string;
  href: Href;
  title: string;
  detail?: string;
  photo?: string;
  icon: ComponentType<{ className?: string }>;
};
type Group = { title: string; options: Option[] };
type Page = { key: string; href: Href; label: string };

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export default function StaffSearch({
  pages,
  close,
}: {
  pages: Page[];
  close: () => void;
}) {
  const locale = useLocale() as Locales;
  const sk = locale === "sk";
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<{ query: string; found?: Found }>();
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const text = query.trim();
  const asks = text.length > 1;

  useEffect(() => {
    if (!asks) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/staff/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: text, locale }),
          signal: request.signal,
        });
        const found = response.ok
          ? ((await response.json()) as Found)
          : undefined;
        setAnswer({ query: text, found });
        setActive(0);
      } catch {
        if (!request.signal.aborted) setAnswer({ query: text });
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [asks, text, locale]);

  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Europe/Bratislava",
  });
  const day = (value: string) =>
    value && !Number.isNaN(Date.parse(value))
      ? date.format(new Date(value))
      : "";
  const joined = (...parts: string[]) => parts.filter(Boolean).join(" · ");
  const found = asks ? answer?.found : undefined;
  const settled = answer?.query === text;

  const wanted = fold(text);
  const places: Option[] = [
    ...pages.map(({ key, href, label }) => ({
      key: "page-" + key,
      href,
      title: label,
      icon: ArrowRightIcon,
    })),
    ...Object.entries(texts[locale]).flatMap(([key, value]) =>
      typeof value === "string"
        ? []
        : [
            {
              key: "setting-" + key,
              href: {
                pathname: "/settings",
                query: { section: key },
              } as const,
              title: value[0],
              detail: sk ? "Nastavenia" : "Settings",
              icon: ArrowRightIcon,
            },
          ],
    ),
  ];
  const write: Option = {
    key: "write",
    href: { pathname: "/orders/messages", query: { write: "1" } },
    title: sk ? "Nová správa" : "New message",
    icon: PencilSquareIcon,
  };
  // The person it is obviously about: the account, or else the latest order.
  const person = found?.people[0] ?? found?.orders[0];
  const groups: Group[] = (
    asks
      ? [
          {
            title: sk ? "Objednávky" : "Orders",
            options: (found?.orders ?? []).map((row) => ({
              key: row.id,
              href: {
                pathname: "/orders/[id]",
                params: { id: row.id },
              } as const,
              title: `#${row.reference} · ${row.name}`,
              detail: joined(
                row.product,
                row.cancelled
                  ? sk
                    ? "Zrušená"
                    : "Cancelled"
                  : copy[locale].status[row.status],
                day(row.created),
              ),
              photo: row.photo
                ? `/api/staff/orders/${row.id}?line=0&photo=0&preview=1`
                : undefined,
              icon: PhotoIcon,
            })),
          },
          {
            title: sk ? "Zákazníci" : "Customers",
            options: (found?.people ?? []).map((row) => ({
              key: row.id,
              href: {
                pathname: "/users/[id]",
                params: { id: row.id },
              } as const,
              title: row.name,
              detail: joined(
                row.name === row.email ? "" : row.email,
                (sk ? "objednávky: " : "orders: ") + row.orders,
              ),
              icon: UserIcon,
            })),
          },
          {
            title: sk ? "Správy" : "Messages",
            options: (found?.messages ?? []).map((row) => ({
              key: row.kind + row.id,
              href: {
                pathname: "/orders/messages",
                query: { [row.kind]: row.id },
              } as const,
              title: row.body,
              detail: joined(row.contact, day(row.created)),
              icon: EnvelopeIcon,
            })),
          },
          {
            title: sk ? "Produkty" : "Products",
            options: (found?.products ?? []).map((row) => ({
              key: row.id,
              href: {
                pathname: "/products/[id]",
                params: { id: row.id },
              } as const,
              title: row.name,
              detail: row.active
                ? undefined
                : sk
                  ? "Nie je v ponuke"
                  : "Not for sale",
              icon: Squares2X2Icon,
            })),
          },
          {
            title: sk ? "Rýchle akcie" : "Quick actions",
            options: [
              ...(person
                ? [
                    {
                      ...write,
                      href: {
                        pathname: "/orders/messages",
                        query: { write: "1", to: person.id },
                      } as const,
                      title: (sk ? "Napísať: " : "Write to ") + person.name,
                    },
                  ]
                : []),
            ],
          },
          {
            title: sk ? "Prejsť na" : "Go to",
            options: places
              .filter(({ title }) => fold(title).includes(wanted))
              .slice(0, 5),
          },
        ]
      : [
          {
            title: sk ? "Prejsť na" : "Go to",
            options: [write, ...places.slice(0, pages.length)],
          },
        ]
  ).filter(({ options }) => options.length);
  const options = groups.flatMap(({ options }) => options);
  const current = options[Math.min(active, options.length - 1)];
  const optionId = (key?: string) => key && "search-" + key;

  function move(to: number) {
    const next = (to + options.length) % options.length;
    setActive(next);
    list.current
      ?.querySelector(`[id="${optionId(options[next].key)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Content
        aria-describedby={undefined}
        align="start"
        maxWidth="680px"
        size="2"
        className="!overflow-hidden !p-0"
      >
        <Dialog.Title className="sr-only">
          {sk ? "Hľadať v administrácii" : "Search the admin"}
        </Dialog.Title>
        <label className="flex items-center gap-3 border-b border-[var(--line)] px-4 focus-within:shadow-[inset_0_0_0_2px_var(--action)]">
          <MagnifyingGlassIcon
            aria-hidden
            className="size-6 shrink-0 text-[var(--muted)]"
          />
          <input
            type="text"
            role="combobox"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            maxLength={254}
            aria-label={sk ? "Hľadať" : "Search"}
            aria-expanded={options.length > 0}
            aria-controls="search-results"
            aria-activedescendant={optionId(current?.key)}
            placeholder={
              sk
                ? "Objednávka, zákazník, správa, produkt"
                : "Order, customer, message, product"
            }
            className="h-16 min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-[var(--muted)]"
            value={query}
            onChange={({ target }) => {
              setQuery(target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (!options.length || event.nativeEvent.isComposing) return;
              if (event.key === "ArrowDown") move(active + 1);
              else if (event.key === "ArrowUp") move(active - 1);
              else if (event.key === "Enter")
                // Following the link keeps Ctrl and Shift working.
                document
                  .getElementById(optionId(current?.key) ?? "")
                  ?.dispatchEvent(
                    new MouseEvent("click", {
                      bubbles: true,
                      cancelable: true,
                      ctrlKey: event.ctrlKey,
                      metaKey: event.metaKey,
                    }),
                  );
              else return;
              event.preventDefault();
            }}
          />
          <Dialog.Close>
            <button
              type="button"
              className="min-h-11 shrink-0 text-sm text-[var(--muted)]"
            >
              {sk ? "Zavrieť" : "Close"}
            </button>
          </Dialog.Close>
        </label>
        <div
          ref={list}
          id="search-results"
          role="listbox"
          aria-label={sk ? "Výsledky" : "Results"}
          className="max-h-[min(36rem,65dvh)] overflow-y-auto p-2"
        >
          {groups.map(({ title, options }) => (
            <div key={title} role="group" aria-label={title}>
              <p
                aria-hidden
                className="px-3 pb-1 pt-3 text-sm font-semibold text-[var(--muted)]"
              >
                {title}
              </p>
              {options.map(
                ({ key, href, title, detail, photo, icon: Icon }) => (
                  <Link
                    key={key}
                    id={optionId(key)}
                    role="option"
                    aria-selected={key === current?.key}
                    tabIndex={-1}
                    prefetch={false}
                    href={href}
                    onClick={(event) => {
                      if (!event.ctrlKey && !event.metaKey && !event.shiftKey)
                        close();
                    }}
                    onPointerMove={() => {
                      const index = groups
                        .flatMap(({ options }) => options)
                        .findIndex((option) => option.key === key);
                      if (index !== active) setActive(index);
                    }}
                    className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 aria-selected:bg-[var(--tint)]"
                  >
                    {photo ? (
                      <Image
                        src={photo}
                        alt=""
                        width={44}
                        height={44}
                        unoptimized
                        className="size-11 shrink-0 rounded-lg bg-[var(--surface)] object-cover"
                      />
                    ) : (
                      <Icon
                        aria-hidden
                        className="size-5 shrink-0 text-[var(--muted)]"
                      />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">
                        {title}
                      </span>
                      {detail && (
                        <span className="block truncate text-sm text-[var(--muted)]">
                          {detail}
                        </span>
                      )}
                    </span>
                  </Link>
                ),
              )}
            </div>
          ))}
        </div>
        <p
          role="status"
          className={
            asks && !(settled && options.length)
              ? "px-5 pb-5 text-[var(--muted)]"
              : "sr-only"
          }
        >
          {!asks
            ? ""
            : !settled
              ? sk
                ? "Hľadám…"
                : "Searching…"
              : !answer.found
                ? sk
                  ? "Hľadanie sa nepodarilo. Skúste to znova."
                  : "The search failed. Try again."
                : options.length
                  ? (sk ? "Výsledky: " : "Results: ") + options.length
                  : sk
                    ? "Nič sme nenašli. Skúste číslo objednávky, meno, e-mail alebo telefón."
                    : "Nothing found. Try an order number, name, email or phone."}
        </p>
      </Dialog.Content>
    </Dialog.Root>
  );
}

import {
  AdjustmentsHorizontalIcon,
  ArrowLeftIcon,
  BanknotesIcon,
  BellIcon,
  BuildingStorefrontIcon,
  ChartBarIcon,
  ClockIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  LinkIcon,
  TruckIcon,
  UserGroupIcon,
} from "@heroicons/react/24/outline";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { auth } from "@/auth";
import { Action, Card, PageHeading, Status } from "@/components/workspace-ui";
import getDb from "@/db";
import { adminAccess } from "@/db/permissions";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import { can } from "@/lib/acl";
import { copy } from "@/shop/copy";
import { defaults, savedDelivery } from "@/shop/current-shipping";
import { merchant } from "@/shop/delivery";
import { enabled as invoicing } from "@/shop/invoices/ledger";
import { sendsMail } from "@/shop/mail";
import { label } from "@/shop/settings/fields";
import {
  preferenceHistory,
  readPreferences,
  revisionOf,
  type Change,
} from "@/shop/settings/preferences";
import { readSettings } from "@/shop/settings/read";
import { wantsAlerts } from "@/shop/staff-alerts";
import { inboxEnabled } from "@/shop/support-mail";
import { configured as verteco } from "@/shop/verteco/client";
import Alerts from "../auth/alerts";
import DeliveryForm from "./delivery";
import DetailsForm from "./details";
import {
  HoursForm,
  LimitsForm,
  MailsForm,
  MarginForm,
  PaymentsForm,
} from "./forms";

const groups = [
  ["shop", ["contact", "hours", "company"]],
  ["sales", ["delivery", "payments", "margin"]],
  ["work", ["limits", "mails", "alerts"]],
  ["access", ["team", "connections"]],
] as const;
type Section = (typeof groups)[number][1][number] | "history";
const icons = {
  contact: BuildingStorefrontIcon,
  hours: ClockIcon,
  company: DocumentTextIcon,
  delivery: TruckIcon,
  payments: BanknotesIcon,
  margin: ChartBarIcon,
  limits: AdjustmentsHorizontalIcon,
  mails: EnvelopeIcon,
  alerts: BellIcon,
  team: UserGroupIcon,
  connections: LinkIcon,
};
/** Each section with one sentence about where a change shows up. */
const texts = {
  sk: {
    shop: "Obchod",
    sales: "Predaj",
    work: "Práca",
    access: "Prístup",
    contact: [
      "Kontakt",
      "Zmení sa v pätičke, na stránke Kontakt, v e-mailoch a v obchodných podmienkach.",
    ],
    hours: [
      "Otváracie hodiny",
      "Podľa nich sa počíta čas na prehľade aj časové limity objednávok.",
    ],
    company: [
      "Fakturačné údaje",
      "Zmenia sa na nových faktúrach. Vystavené faktúry ostanú rovnaké.",
    ],
    delivery: [
      "Doručenie",
      "Zákazník s rozpracovanou objednávkou uvidí novú cenu pred odoslaním.",
    ],
    payments: [
      "Spôsoby platby",
      "Vypnutý spôsob sa v pokladni neponúka. Prijatých objednávok sa to netýka.",
    ],
    margin: ["Hranice marže", "Podľa nich sa farbia štítky s maržou."],
    limits: [
      "Časové limity",
      "Po uplynutí limitu sa objednávka objaví v Problémoch a označí sa, že mešká.",
    ],
    mails: [
      "Texty e-mailov",
      "Úvodný text e-mailu o stave objednávky. Prázdne pole použije pôvodný text.",
    ],
    alerts: [
      "Moje upozornenia",
      "Platia iba pre vás. Kolegovia si nastavia vlastné.",
    ],
    team: ["Tím", "Administrátor vidí všetko vrátane financií."],
    connections: ["Prepojenia", "Služby, ktoré Pixea používa."],
    history: ["História zmien", "Kto a kedy zmenil nastavenia."],
  },
  en: {
    shop: "Shop",
    sales: "Sales",
    work: "Work",
    access: "Access",
    contact: [
      "Contact",
      "Shown in the footer, on the Contact page, in emails and in the terms.",
    ],
    hours: [
      "Opening hours",
      "Used for the time on the dashboard and for order time limits.",
    ],
    company: [
      "Company details",
      "Used on new invoices. Issued invoices stay the same.",
    ],
    delivery: [
      "Delivery",
      "Customers in checkout see the new price before they order.",
    ],
    payments: [
      "Payment methods",
      "Checkout doesn’t offer a method that is off. Accepted orders don’t change.",
    ],
    margin: ["Margin limits", "They decide the colour of margin labels."],
    limits: [
      "Time limits",
      "Past its limit, an order shows up in Problems and is marked as late.",
    ],
    mails: [
      "Email texts",
      "The opening text of emails about an order’s status. An empty field keeps the usual text.",
    ],
    alerts: ["My alerts", "Only for you. Colleagues set up their own."],
    team: ["Team", "An admin sees everything, including finances."],
    connections: ["Connections", "Services Pixea uses."],
    history: ["History of changes", "Who changed the settings and when."],
  },
} as const;

const clock = (minutes: number) =>
  Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0");

/** A saved setting in a few words. */
function describe({ key, value }: Pick<Change, "key" | "value">, sk: boolean) {
  const on = (is: unknown) =>
    is ? (sk ? "zapnuté" : "on") : sk ? "vypnuté" : "off";
  const v = value as Record<string, never>;
  if (key === "hours") {
    const off = (v.closed as unknown[]).length;
    return (
      `${clock(v.opens)} – ${clock(v.closes)}` +
      (off ? (sk ? `, ďalšie voľno: ${off}` : `, days off: ${off}`) : "")
    );
  }
  if (key === "reward") return v.percent + " %";
  if (key === "margin")
    return sk
      ? `dobrá od ${v.good} %, nízka pod ${v.low} %`
      : `good from ${v.good}%, low under ${v.low}%`;
  if (key === "payments")
    return sk
      ? `prevod ${on(v.transfer)}, dobierka ${on(v.collection)}`
      : `transfer ${on(v.transfer)}, cash ${on(v.collection)}`;
  if (key === "limits")
    return (["new", "processed", "prepared", "delivery"] as const)
      .map(
        (stage) =>
          copy[sk ? "sk" : "en"].status[stage] +
          " " +
          (v[stage] ? v[stage] + " h" : "–"),
      )
      .join(", ");
  return Object.values(v as Record<string, { sk: string; en: string }>)
    .flatMap((text) => [text.sk, text.en])
    .filter(Boolean)
    .join(" · ");
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string }>;
}) {
  const locale = (await getLocale()) as Locales;
  const user = (await auth())?.user;
  const query = await searchParams;
  const t = texts[locale];
  const wanted =
    query.section === "history" ||
    groups.some(([, list]) =>
      (list as readonly string[]).includes(query.section ?? ""),
    )
      ? (query.section as Section)
      : undefined;
  if (!can(user, "backOffice") || !user.id) {
    const path = getPathname({
      locale,
      href: {
        pathname: "/settings",
        query: wanted ? { section: wanted } : {},
      },
    });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const sk = locale === "sk";
  // A computer shows the first section, a phone the menu.
  const section = wanted ?? "contact";
  const db = getDb().$client;
  const values = await readPreferences(db);
  const changes = await preferenceHistory(db);
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });

  const details = async (part: "contact" | "company") => {
    const { current, revision, locked, available } = await readSettings(db);
    return (
      <DetailsForm
        key={part + revision}
        section={part}
        current={current}
        revision={revision}
        locked={locked}
        available={available}
      />
    );
  };
  const common = <
    K extends "hours" | "limits" | "margin" | "payments" | "mails",
  >(
    key: K,
  ) => ({
    key: key + revisionOf(changes, key),
    value: values[key],
    revision: revisionOf(changes, key),
    sk,
  });

  async function team() {
    const { results } = await db
      .prepare(
        `SELECT id,name,email FROM user WHERE ${adminAccess} ORDER BY coalesce(name,email)`,
      )
      .all<{ id: string; name: string | null; email: string }>();
    return (
      <Card>
        <ul className="divide-y divide-[var(--line)]">
          {results.map(({ id, name, email }) => (
            <li
              key={id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0"
            >
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="font-semibold">
                  {name || email}
                  {id === user?.id && (sk ? " (vy)" : " (you)")}
                </p>
                {name && <p className="text-[var(--muted)]">{email}</p>}
              </div>
              <Action asChild>
                <Link
                  prefetch={false}
                  href={{ pathname: "/users/[id]", params: { id } }}
                >
                  {sk ? "Otvoriť účet" : "Open account"}
                </Link>
              </Action>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[var(--muted)]">
            {sk
              ? "Nového člena pridáte tak, že jeho účtu dáte rolu Administrátor."
              : "To add somebody, give their account the Admin role."}
          </p>
          <Action asChild>
            <Link prefetch={false} href="/users">
              {sk ? "Vybrať účet" : "Choose an account"}
            </Link>
          </Action>
        </div>
      </Card>
    );
  }

  async function connections() {
    const env = process.env;
    const live = env.PIXEA_ENVIRONMENT === "production";
    const [synced, parcel] = await Promise.all([
      db
        .prepare("SELECT max(lastSync) at FROM bankSync")
        .first<string>("at")
        .catch(() => null),
      db
        .prepare(
          "SELECT state,created FROM packetaDraft ORDER BY created DESC LIMIT 1",
        )
        .first<{ state: string; created: number }>()
        .catch(() => null),
    ]);
    const at = (value: string | number) => {
      const time = new Date(value);
      return Number.isNaN(time.getTime()) ? "" : date.format(time);
    };
    const rows: [string, string, boolean, string?][] = [
      [
        "Fio banka",
        sk ? "Načítava prevody na účet" : "Reads bank transfers",
        live && env.PIXEA_FIO_MODE === "match" && !!merchant(),
        synced
          ? (sk ? "Naposledy načítané " : "Last read ") + at(synced)
          : undefined,
      ],
      [
        "Packeta",
        sk
          ? "Výdajné miesta, zásielky a štítky"
          : "Pickup points, parcels and labels",
        live && !!env.PACKETA_API_KEY && !!env.PACKETA_API_PASSWORD,
        parcel
          ? (sk ? "Posledná zásielka " : "Last parcel ") +
            at(parcel.created) +
            (parcel.state === "review"
              ? sk
                ? ", nepotvrdená"
                : ", not confirmed"
              : "")
          : undefined,
      ],
      [
        "Resend",
        sk ? "Odosiela e-maily zákazníkom" : "Sends emails to customers",
        sendsMail(),
      ],
      [
        sk ? "Prijaté e-maily" : "Received emails",
        sk ? "Odpovede zákazníkov v Správach" : "Customer replies in Messages",
        inboxEnabled(),
      ],
      [
        "Verteco",
        sk ? "Doručuje e-faktúry cez Peppol" : "Delivers e-invoices via Peppol",
        invoicing(env) && !!verteco(env),
      ],
    ];
    return (
      <Card>
        <ul className="divide-y divide-[var(--line)]">
          {rows.map(([name, text, on, detail]) => (
            <li
              key={name}
              className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
            >
              <div>
                <p className="font-semibold">{name}</p>
                <p className="text-[var(--muted)]">{text}</p>
                {detail && <p className="text-sm">{detail}</p>}
              </div>
              <Status tone={on ? "ok" : "quiet"}>
                {on
                  ? sk
                    ? "Nastavené"
                    : "Set up"
                  : sk
                    ? "Nie je nastavené"
                    : "Not set up"}
              </Status>
            </li>
          ))}
        </ul>
        <p className="text-sm text-[var(--muted)]">
          {sk
            ? "Kľúče k službám sa nastavujú na serveri, nie tu. Zlyhania nájdete v Problémoch."
            : "Service keys are set on the server, not here. Failures show up in Problems."}
        </p>
      </Card>
    );
  }

  async function history() {
    const d = await getTranslations("ShopDetails");
    const { past } = await readSettings(db);
    const empty = (value: string) => value || d("empty");
    const entries = [
      ...past.map((entry) => ({
        id: "details-" + entry.id,
        at: entry.date.getTime(),
        by: entry.changedBy,
        rows: entry.changes.map(({ name, from, to }) => ({
          name: d(label(name)),
          from: empty(from),
          to: empty(to),
        })),
      })),
      ...changes.map((change) => ({
        id: "setting-" + change.id,
        at: change.changedAt,
        by: change.changedBy,
        rows: [
          {
            name:
              change.key === "reward"
                ? sk
                  ? "Zľava za hodnotenie"
                  : "Discount for feedback"
                : t[change.key][0],
            from: change.previous
              ? describe({ key: change.key, value: change.previous }, sk)
              : "",
            to: describe(change, sk) || (sk ? "pôvodné texty" : "usual texts"),
          },
        ],
      })),
    ].sort((a, b) => b.at - a.at);
    return (
      <Card>
        {entries.length ? (
          <ol className="divide-y divide-[var(--line)]">
            {entries.map(({ id, at, by, rows }) => (
              <li
                key={id}
                className="py-4 [overflow-wrap:anywhere] first:pt-0 last:pb-0"
              >
                <p className="text-sm text-[var(--muted)]">
                  {date.format(at)} · {by || d("someone")}
                </p>
                <ul className="mt-1 grid gap-1">
                  {rows.map(({ name, from, to }) => (
                    <li key={name}>
                      <span className="font-semibold">{name}:</span>{" "}
                      {from && (
                        <>
                          <del className="text-[var(--muted)]">{from}</del>{" "}
                          →{" "}
                        </>
                      )}
                      {to}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        ) : (
          <p>{sk ? "Zatiaľ sa nič nezmenilo." : "Nothing has changed yet."}</p>
        )}
      </Card>
    );
  }

  const content: Record<Section, () => ReactNode | Promise<ReactNode>> = {
    contact: () => details("contact"),
    company: () => details("company"),
    hours: () => {
      const { key, ...props } = common("hours");
      return <HoursForm key={key} {...props} />;
    },
    limits: () => {
      const { key, ...props } = common("limits");
      return <LimitsForm key={key} {...props} />;
    },
    margin: () => {
      const { key, ...props } = common("margin");
      return <MarginForm key={key} {...props} />;
    },
    payments: () => {
      const { key, ...props } = common("payments");
      return <PaymentsForm key={key} {...props} account={!!merchant()} />;
    },
    mails: () => {
      const { key, ...props } = common("mails");
      const usual = (stage: "processed" | "prepared") => ({
        sk: copy.sk.progress[stage],
        en: copy.en.progress[stage],
      });
      return (
        <MailsForm
          key={key}
          {...props}
          names={{
            new: sk ? "Potvrdenie objednávky" : "Order confirmation",
            processed: copy[locale].status.processed,
            prepared: copy[locale].status.prepared,
            delivery: copy[locale].status.delivery,
          }}
          usual={{
            new: { sk: copy.sk.next, en: copy.en.next },
            processed: usual("processed"),
            prepared: usual("prepared"),
            delivery: {
              sk: "Bez úvodného textu",
              en: "No opening text",
            },
          }}
        />
      );
    },
    delivery: async () => (
      <DeliveryForm settings={(await savedDelivery()) ?? defaults} sk={sk} />
    ),
    alerts: async () =>
      user.email && (
        <Alerts email={user.email} on={await wantsAlerts(db, user.id!)} />
      ),
    team,
    connections,
    history,
  };
  return (
    <Container className="w-full" mt="5">
      <PageHeading title={sk ? "Nastavenia" : "Settings"}>
        <Action asChild>
          <Link
            prefetch={false}
            href={{ pathname: "/settings", query: { section: "history" } }}
          >
            {t.history[0]}
          </Link>
        </Action>
      </PageHeading>
      <div className="my-5 grid items-start gap-8 lg:grid-cols-[14rem_minmax(0,44rem)]">
        <nav
          aria-label={sk ? "Nastavenia" : "Settings"}
          className={wanted ? "max-lg:hidden" : undefined}
        >
          {groups.map(([group, list], index) => (
            <div
              key={group}
              className={
                index ? "mt-3 border-t border-[var(--line)] pt-4" : undefined
              }
            >
              <h2 className="mb-1.5 px-3 text-lg">{t[group]}</h2>
              <ul>
                {list.map((key) => {
                  const Icon = icons[key];
                  return (
                    <li key={key}>
                      <Link
                        prefetch={false}
                        href={{
                          pathname: "/settings",
                          query: { section: key },
                        }}
                        aria-current={key === section ? "page" : undefined}
                        className="flex min-h-11 items-center gap-3 rounded-[0.625rem] px-3 hover:bg-[var(--surface)] lg:aria-[current=page]:bg-[var(--tint)] lg:aria-[current=page]:font-semibold lg:aria-[current=page]:text-[var(--link)]"
                      >
                        <Icon aria-hidden className="size-5 shrink-0" />
                        {t[key][0]}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <section
          aria-labelledby="section"
          className={"min-w-0" + (wanted ? "" : " max-lg:hidden")}
        >
          <Link
            prefetch={false}
            href="/settings"
            className="mb-2 inline-flex min-h-11 items-center gap-2 font-medium text-[var(--link)] hover:underline lg:hidden"
          >
            <ArrowLeftIcon aria-hidden className="size-4" />
            {sk ? "Všetky nastavenia" : "All settings"}
          </Link>
          <h2 id="section">{t[section][0]}</h2>
          <p className="mb-5 mt-1 text-[var(--muted)]">{t[section][1]}</p>
          {await content[section]()}
        </section>
      </div>
    </Container>
  );
}

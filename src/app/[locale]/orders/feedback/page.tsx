import { Container } from "@radix-ui/themes";
import { DateTime } from "luxon";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";
import { auth } from "@/auth";
import { Action, Card, PageHeading, Status } from "@/components/workspace-ui";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import { can } from "@/lib/acl";
import { money } from "@/shop/copy";
import { reviewLimit } from "@/shop/feedback";
import {
  deliveredSince,
  feedbackEntries,
  moodOf,
  rewardResult,
  summarize,
  topics,
  type Entry,
} from "@/shop/feedback-insights";
import {
  preferenceHistory,
  readPreferences,
  revisionOf,
} from "@/shop/settings/preferences";
import { staff } from "@/shop/staff-labels";
import { plural } from "@/utils/plural";
import Form, { EditLabels, Hide, ReplyLink } from "./form";
import { moodNames, topicNames } from "./labels";
import { RewardForm } from "./reward";

const views = ["answers", "overview", "website", "rewards"] as const;
type View = (typeof views)[number];
const shows = ["pending", "unanswered", "all"] as const;
type Show = (typeof shows)[number];
const periods = ["month", "year", "twelve"] as const;
type Period = (typeof periods)[number];
type Query = Partial<
  Record<"view" | "show" | "topic" | "product" | "period" | "page", string>
>;
const pick = <T extends string>(list: readonly T[], value: unknown) =>
  list.find((item) => item === value);

function Stat({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  tone?: ComponentProps<typeof Card>["tone"];
}) {
  return (
    <Card tone={tone ?? "quiet"} className="!gap-1">
      <p className="text-[var(--muted)]">{label}</p>
      <p className="text-3xl font-bold tabular-nums">{value}</p>
      {detail && <p className="text-sm text-[var(--muted)]">{detail}</p>}
    </Card>
  );
}

export default async function FeedbackPage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const locale = (await getLocale()) as Locales;
  const user = (await auth())?.user;
  const query = await searchParams;
  const view = pick(views, query.view) ?? "answers";
  if (!can(user, "backOffice") || !user.id) {
    const path = getPathname({
      locale,
      href: {
        pathname: "/orders/feedback",
        query: view === "answers" ? {} : { view },
      },
    });
    redirect("/" + locale + "/auth?" + new URLSearchParams({ redirect: path }));
  }
  const sk = locale === "sk";
  const t = await getTranslations("Feedback");
  const s = staff[locale];
  const names = topicNames(sk);
  const moods = moodNames(sk);
  const db = getDb().$client;
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Europe/Bratislava",
  });
  const percent = (part: number, whole: number) =>
    new Intl.NumberFormat(locale, {
      style: "percent",
      maximumFractionDigits: 0,
    }).format(whole ? part / whole : 0);
  const quoted = (text: string, language: Locales) =>
    language === "sk" ? `„${text}“` : `“${text}”`;
  const now = DateTime.now().setZone("Europe/Bratislava");

  const tab = (key: View, label: string) => (
    <Link
      key={key}
      prefetch={false}
      href={{
        pathname: "/orders/feedback",
        query: key === "answers" ? {} : { view: key },
      }}
      aria-current={view === key ? "page" : undefined}
    >
      {label}
    </Link>
  );
  /** A choice within one view. */
  const choices = <T extends string>(
    label: string,
    options: (readonly [T, string, Query])[],
    current?: T,
  ) => (
    <nav
      aria-label={label}
      className="my-4 flex w-fit max-w-full flex-wrap rounded-xl bg-[var(--surface)] p-1"
    >
      {options.map(([key, name, to]) => (
        <Link
          key={key}
          prefetch={false}
          href={{ pathname: "/orders/feedback", query: to }}
          aria-current={key === current ? "true" : undefined}
          className="flex min-h-10 items-center rounded-lg px-3 aria-[current=true]:bg-[var(--page)] aria-[current=true]:font-semibold aria-[current=true]:shadow-sm [@media(pointer:coarse)]:min-h-11"
        >
          {name}
        </Link>
      ))}
    </nav>
  );
  const orderLink = (id: string, reference: string) => (
    <Link
      className="text-link font-semibold"
      prefetch={false}
      href={{ pathname: "/orders/[id]", params: { id } }}
    >
      #{reference}
    </Link>
  );
  const productNames = ({ products }: Entry) =>
    products.map(({ name }) => name?.[locale]).join(", ");

  async function answers() {
    const entries = await feedbackEntries(db);
    const topic = pick(topics, query.topic);
    const product = query.product;
    const waits = (entry: Entry) =>
      moodOf(entry.labels) === "criticism" && !entry.answered;
    const pending = entries.filter((entry) => entry.pending);
    const unanswered = entries.filter(waits);
    const filtered = !!topic || !!product;
    const show: Show = filtered
      ? "all"
      : (pick(shows, query.show) ?? "pending");
    const list = { pending, unanswered, all: entries }[show].filter(
      (entry) =>
        (!topic || entry.labels.some((label) => label.topic === topic)) &&
        (!product || entry.products.some(({ id }) => id === product)),
    );
    const page =
      query.page && /^[1-9]\d{0,6}$/.test(query.page) ? Number(query.page) : 1;
    const shown = list.slice((page - 1) * reviewLimit, page * reviewLimit);
    const keep: Query = {
      ...(show !== "pending" && !filtered && { show }),
      ...(topic && { topic }),
      ...(product && { product }),
    };
    return (
      <>
        {choices<Show>(
          sk ? "Odpovede" : "Responses",
          [
            [
              "pending",
              (sk ? "Na schválenie " : "To approve ") + pending.length,
              {},
            ],
            [
              "unanswered",
              (sk ? "Kritika bez odpovede " : "Criticism to answer ") +
                unanswered.length,
              { show: "unanswered" },
            ],
            [
              "all",
              (sk ? "Všetky " : "All ") + entries.length,
              { show: "all" },
            ],
          ],
          filtered ? undefined : show,
        )}
        {filtered && (
          <p className="mb-4 flex flex-wrap items-center gap-x-3">
            <span>
              {[
                topic && names[topic],
                product &&
                  entries
                    .flatMap(({ products }) => products)
                    .find(({ id }) => id === product)?.name[locale],
              ]
                .filter(Boolean)
                .join(", ")}
              : {list.length}
            </span>
            <Link
              prefetch={false}
              href={{ pathname: "/orders/feedback", query: { show: "all" } }}
              className="text-link"
            >
              {sk ? "Zrušiť filter" : "Clear the filter"}
            </Link>
          </p>
        )}
        {shown.map((entry) => {
          const mood = moodOf(entry.labels);
          const critical = mood === "criticism";
          return (
            <section
              key={entry.orderId + ":" + entry.revision}
              className="card mt-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <h2 className="text-lg">{productNames(entry)}</h2>
                  <p className="text-sm text-[var(--muted)]">
                    {orderLink(entry.orderId, entry.reference)} ·{" "}
                    <time dateTime={entry.created}>
                      {date.format(new Date(entry.created))}
                    </time>{" "}
                    · {entry.language.toUpperCase()} ·{" "}
                    {entry.withdrawnAt
                      ? sk
                        ? "súhlas odvolal"
                        : "permission withdrawn"
                      : entry.state === "published"
                        ? sk
                          ? "na webe"
                          : "on the website"
                        : entry.consentedAt
                          ? sk
                            ? "súhlasí so zverejnením"
                            : "may be published"
                          : sk
                            ? "len pre nás"
                            : "only for us"}
                  </p>
                </div>
                {mood && (
                  <Status tone={critical ? "warn" : "ok"}>{moods[mood]}</Status>
                )}
              </div>
              {entry.pending ? (
                <Form
                  id={entry.orderId}
                  revision={entry.revision!}
                  response={entry.response}
                  percent={entry.percent ?? 0}
                  reply={critical && !entry.answered ? "main" : "plain"}
                />
              ) : (
                <>
                  <blockquote className="whitespace-pre-line text-lg leading-relaxed [overflow-wrap:anywhere]">
                    {entry.response}
                  </blockquote>
                  {critical && !entry.answered && (
                    <div className="flex justify-end">
                      <ReplyLink id={entry.orderId} sk={sk} main />
                    </div>
                  )}
                </>
              )}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--line)] pt-3 text-sm text-[var(--muted)]">
                <span>
                  {entry.labels.length
                    ? entry.labels
                        .map(
                          (label) =>
                            `${names[label.topic]}: ${moods[label.mood].toLowerCase()}`,
                        )
                        .join(", ")
                    : sk
                      ? "Bez témy"
                      : "No topic"}
                  {entry.answered && (sk ? " · odpovedali ste" : " · answered")}
                </span>
                <EditLabels
                  id={entry.orderId}
                  labels={entry.labels}
                  checked={entry.checked}
                />
              </div>
            </section>
          );
        })}
        {!shown.length && (
          <p className="my-5">
            {show === "pending"
              ? t("empty")
              : show === "unanswered"
                ? sk
                  ? "Na každú kritiku ste odpovedali."
                  : "You’ve answered all criticism."
                : sk
                  ? "Zatiaľ žiadne odpovede."
                  : "No responses yet."}
          </p>
        )}
        <nav className="my-5 flex justify-between">
          {page > 1 && (
            <Link
              className="text-link"
              href={{
                pathname: "/orders/feedback",
                query: { ...keep, page: String(page - 1) },
              }}
            >
              {s.previous}
            </Link>
          )}
          {list.length > page * reviewLimit && (
            <Link
              className="text-link ml-auto"
              href={{
                pathname: "/orders/feedback",
                query: { ...keep, page: String(page + 1) },
              }}
            >
              {s.next}
            </Link>
          )}
        </nav>
      </>
    );
  }

  async function overview() {
    const period: Period = pick(periods, query.period) ?? "twelve";
    const start = {
      month: now.minus({ days: 30 }),
      year: now.startOf("year"),
      twelve: now.minus({ months: 11 }).startOf("month"),
    }[period];
    const since = start.toUTC().toISO()!;
    const [entries, delivered] = await Promise.all([
      feedbackEntries(db, since),
      deliveredSince(db, since),
    ]);
    const sum = summarize(entries);
    const most = Math.max(1, ...sum.topics.map(({ total }) => total));
    const months: { label: string; count: number }[] = [];
    for (
      let month = start.startOf("month");
      month <= now;
      month = month.plus({ months: 1 })
    )
      months.push({
        label: month.setLocale(locale).toLocaleString({ month: "short" }),
        count: entries.filter(({ created }) =>
          DateTime.fromISO(created).setZone(now.zone).hasSame(month, "month"),
        ).length,
      });
    const peak = Math.max(1, ...months.map(({ count }) => count));
    const repeated = sum.repeated;
    const oldest = sum.unanswered.at(-1);
    const top = sum.topics
      .filter(({ criticism }) => criticism)
      .sort((a, b) => b.criticism - a.criticism)[0];
    const filter = (to: Query) =>
      ({ pathname: "/orders/feedback", query: to }) as const;
    return (
      <>
        {choices<Period>(
          sk ? "Obdobie" : "Period",
          (
            [
              ["month", sk ? "30 dní" : "30 days"],
              ["year", sk ? "Od januára" : "Since January"],
              ["twelve", sk ? "12 mesiacov" : "12 months"],
            ] as const
          ).map(([key, label]) => [
            key,
            label,
            { view: "overview", period: key },
          ]),
          period,
        )}
        <div className="grid gap-3 xs:grid-cols-2 lg:grid-cols-4">
          <Stat
            label={sk ? "Spokojní zákazníci" : "Happy customers"}
            value={sum.total ? `${sum.happy} / ${sum.total}` : "–"}
            detail={
              sum.total > 0 &&
              percent(sum.happy, sum.total) +
                (sk ? " odpovedí chváli" : " of responses are praise")
            }
          />
          <Stat
            label={sk ? "Kritické odpovede" : "Critical responses"}
            value={sum.criticised}
            tone={sum.criticised ? "waste" : undefined}
            detail={
              top &&
              (sk ? "najčastejšie: " : "most often: ") +
                names[top.topic].toLowerCase()
            }
          />
          <Stat
            label={sk ? "Odpovedalo" : "Responded"}
            value={sum.total}
            detail={
              sk
                ? `doručených bolo ${plural(delivered, "objednávka", "objednávky", "objednávok")}`
                : `${plural(delivered, "order", "orders")} delivered`
            }
          />
          <Stat
            label={sk ? "Čaká na našu odpoveď" : "Waiting for our reply"}
            value={sum.unanswered.length}
            tone={sum.unanswered.length ? "task" : undefined}
            detail={
              oldest && (
                <Link
                  className="text-link"
                  prefetch={false}
                  href={filter({ show: "unanswered" })}
                >
                  {(sk ? "najdlhšie od " : "longest since ") +
                    date.format(new Date(oldest.created))}
                </Link>
              )
            }
          />
        </div>
        {!sum.total ? (
          <p className="my-5">
            {sk
              ? "V tomto období nikto neodpovedal."
              : "Nobody responded in this period."}
          </p>
        ) : (
          <div className="my-5 grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
              <Card
                title={
                  sk
                    ? "Čo zákazníci chvália a čo kritizujú"
                    : "What customers praise and criticise"
                }
              >
                <ul className="grid gap-1">
                  {sum.topics.map(({ topic, praise, criticism }) => (
                    <li key={topic}>
                      <Link
                        prefetch={false}
                        href={filter({ topic })}
                        className="-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-lg p-2 hover:bg-[var(--surface)] sm:grid-cols-[10rem_minmax(0,1fr)_11rem]"
                      >
                        <span className="font-semibold">{names[topic]}</span>
                        <span
                          aria-hidden
                          className="flex h-4 gap-0.5 max-sm:col-span-2 max-sm:row-start-2"
                        >
                          {praise > 0 && (
                            <span
                              className="rounded-r bg-[var(--praise)]"
                              style={{ width: (praise / most) * 100 + "%" }}
                            />
                          )}
                          {criticism > 0 && (
                            <span
                              className="rounded-r bg-[var(--criticism)]"
                              style={{ width: (criticism / most) * 100 + "%" }}
                            />
                          )}
                        </span>
                        <span className="text-sm text-[var(--muted)]">
                          {[
                            praise &&
                              `${praise}× ${moods.praise.toLowerCase()}`,
                            criticism &&
                              `${criticism}× ${moods.criticism.toLowerCase()}`,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[var(--muted)]">
                  {(["praise", "criticism"] as const).map((mood) => (
                    <span key={mood} className="flex items-center gap-1.5">
                      <span
                        aria-hidden
                        className="size-3 rounded-sm"
                        style={{ background: `var(--${mood})` }}
                      />
                      {moods[mood].toLowerCase()}
                    </span>
                  ))}
                  <span>
                    {sk
                      ? "Témy navrhuje Pixea podľa slov v odpovedi. Opravíte ich pri odpovedi."
                      : "Pixea guesses topics from the words used. Correct them at the response."}
                  </span>
                </p>
              </Card>
              <Card title={sk ? "Podľa produktu" : "By product"}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="text-sm text-[var(--muted)]">
                      <tr>
                        {(sk
                          ? [
                              "Produkt",
                              "Odpovede",
                              "Pochvala",
                              "Kritika",
                              "Najčastejšie",
                            ]
                          : [
                              "Product",
                              "Responses",
                              "Praise",
                              "Criticism",
                              "Most often",
                            ]
                        ).map((label) => (
                          <th key={label} className="py-2 pr-4 font-semibold">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {sum.products.map((row) => (
                        <tr key={row.id}>
                          <th scope="row" className="py-2.5 pr-4 font-semibold">
                            <Link
                              prefetch={false}
                              className="text-link"
                              href={filter({ product: row.id })}
                            >
                              {row.name[locale]}
                            </Link>
                          </th>
                          <td className="pr-4 tabular-nums">{row.total}</td>
                          <td className="pr-4 tabular-nums">{row.praise}</td>
                          <td className="pr-4 tabular-nums">
                            {row.criticism ? (
                              <Status tone="warn">{row.criticism}</Status>
                            ) : (
                              0
                            )}
                          </td>
                          <td>{row.most ? names[row.most] : "–"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
              <Card
                tone={repeated ? "task" : undefined}
                title={sk ? "Čo sa opakuje" : "What keeps coming up"}
              >
                {repeated ? (
                  <>
                    <p className="font-semibold">
                      {
                        sum.products.find(({ id }) => id === repeated.productId)
                          ?.name[locale]
                      }
                      : {names[repeated.topic].toLowerCase()}
                    </p>
                    <p>
                      {sk
                        ? `Kritizuje to ${plural(repeated.count, "odpoveď", "odpovede", "odpovedí")} z ${sum.products.find(({ id }) => id === repeated.productId)?.total}.`
                        : `${repeated.count} of ${sum.products.find(({ id }) => id === repeated.productId)?.total} responses criticise it.`}
                    </p>
                    <Action asChild>
                      <Link
                        prefetch={false}
                        href={filter({
                          topic: repeated.topic,
                          product: repeated.productId,
                        })}
                      >
                        {sk ? "Pozrieť odpovede" : "See the responses"}
                      </Link>
                    </Action>
                  </>
                ) : (
                  <p>
                    {sk
                      ? "Žiadna kritika sa neopakuje."
                      : "No criticism has come up twice."}
                  </p>
                )}
              </Card>
              {months.length > 1 && (
                <Card
                  title={sk ? "Odpovede po mesiacoch" : "Responses by month"}
                >
                  <ol className="flex h-40 min-w-0 items-end gap-0.5 xs:gap-1.5">
                    {months.map(({ label, count }, index) => (
                      <li
                        key={index}
                        className="flex min-w-0 flex-1 flex-col items-center gap-1 text-sm"
                      >
                        <strong className="tabular-nums">{count}</strong>
                        <span
                          aria-hidden
                          className="w-full max-w-10 rounded-t bg-[var(--action)]"
                          style={{ height: (count / peak) * 90 + "px" }}
                        />
                        <span className="text-xs text-[var(--muted)] max-xs:text-[0.625rem]">
                          {label}
                        </span>
                      </li>
                    ))}
                  </ol>
                </Card>
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  async function website() {
    const all = await feedbackEntries(db);
    const quotes = all
      .filter(({ publishedAt }) => publishedAt)
      .sort((a, b) => (a.publishedAt! < b.publishedAt! ? 1 : -1));
    const live = (language: Locales) =>
      quotes.find(
        (entry) => entry.state === "published" && entry.language === language,
      );
    return (
      <>
        <p className="my-4 max-w-2xl text-[var(--muted)]">
          {sk
            ? "Na stránke Kontakt je jedna citácia v každom jazyku. Zákazník môže súhlas kedykoľvek odvolať a citácia zmizne."
            : "The Contact page shows one quote per language. Customers can withdraw their permission at any time, and the quote disappears."}
        </p>
        <div className="grid gap-5 lg:grid-cols-2">
          {(["sk", "en"] as const).map((language) => {
            const quote = live(language);
            const waiting = all.filter(
              (entry) => entry.pending && entry.language === language,
            ).length;
            return (
              <Card
                key={language}
                title={
                  language === "sk"
                    ? sk
                      ? "Slovenský web"
                      : "Slovak website"
                    : sk
                      ? "Anglický web"
                      : "English website"
                }
                action={
                  <Status tone={quote ? "ok" : "quiet"}>
                    {quote
                      ? sk
                        ? "Zobrazuje sa"
                        : "Showing"
                      : sk
                        ? "Prázdne"
                        : "Empty"}
                  </Status>
                }
              >
                {quote ? (
                  <>
                    <blockquote className="text-lg [overflow-wrap:anywhere]">
                      {quoted(quote.excerpt!, language)}
                    </blockquote>
                    <p className="text-sm text-[var(--muted)]">
                      {orderLink(quote.orderId, quote.reference)} ·{" "}
                      {sk ? "na webe od " : "on the website since "}
                      {date.format(new Date(quote.publishedAt!))}
                    </p>
                    <div className="flex flex-wrap justify-end gap-3">
                      <Hide
                        key={quote.orderId}
                        id={quote.orderId}
                        revision={quote.revision!}
                      />
                      <Action asChild>
                        <Link
                          prefetch={false}
                          locale={language}
                          href="/contact"
                        >
                          {sk ? "Otvoriť stránku" : "Open the page"}
                        </Link>
                      </Action>
                    </div>
                  </>
                ) : (
                  <p>
                    {waiting
                      ? sk
                        ? `Na schválenie čaká ${plural(waiting, "odpoveď", "odpovede", "odpovedí")} v tomto jazyku.`
                        : `${plural(waiting, "response", "responses")} in this language can be approved.`
                      : sk
                        ? "Zatiaľ niet odpovede v tomto jazyku, ktorú by sme mohli zverejniť. Citácie neprekladáme."
                        : "There is no response in this language we could publish yet. Quotes aren’t translated."}
                  </p>
                )}
              </Card>
            );
          })}
        </div>
        {quotes.length > 0 && (
          <Card
            className="my-5"
            title={sk ? "Doterajšie citácie" : "All quotes so far"}
          >
            <ul className="divide-y divide-[var(--line)]">
              {quotes.map((entry) => (
                <li
                  key={entry.orderId}
                  className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3"
                >
                  <p className="min-w-0 flex-1 basis-72 [overflow-wrap:anywhere]">
                    {quoted(entry.excerpt!, entry.language)}
                  </p>
                  <p className="text-sm text-[var(--muted)]">
                    {entry.language.toUpperCase()} ·{" "}
                    {date.format(new Date(entry.publishedAt!))}
                    {(entry.withdrawnAt || entry.hiddenAt) &&
                      " – " +
                        date.format(
                          new Date(entry.withdrawnAt ?? entry.hiddenAt!),
                        )}
                    {entry.withdrawnAt &&
                      (sk ? ", súhlas odvolaný" : ", permission withdrawn")}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </>
    );
  }

  async function rewards() {
    const since = now.startOf("year").toUTC().toISO()!;
    const [all, delivered, result, { reward }, changes] = await Promise.all([
      feedbackEntries(db),
      deliveredSince(db, since),
      rewardResult(db, since),
      readPreferences(db),
      preferenceHistory(db),
    ]);
    const recent = all.filter(({ created }) => created >= since);
    const given = recent.filter((entry) => entry.percent);
    const used = given.filter(({ redeemedBy }) => redeemedBy);
    const steps = [
      [sk ? "Doručené objednávky" : "Delivered orders", delivered, ""],
      [
        sk ? "Odpovedali" : "Responded",
        recent.length,
        percent(recent.length, delivered) +
          (sk ? " z doručených" : " of delivered"),
      ],
      [
        sk ? "Dostali zľavu" : "Got a discount",
        given.length,
        percent(given.length, recent.length) +
          (sk ? " z odpovedí" : " of responses"),
      ],
      [
        sk ? "Zľavu využili" : "Used the discount",
        used.length,
        percent(used.length, given.length) +
          (sk ? " zo zliav" : " of discounts"),
      ],
    ] as const;
    const widest = Math.max(1, ...steps.map(([, count]) => count));
    const discounts = all.filter((entry) => entry.percent).slice(0, 20);
    return (
      <div className="my-5 grid grid-cols-[minmax(0,1fr)] gap-5">
        <div className="grid gap-3 xs:grid-cols-2 lg:grid-cols-4">
          <Stat
            label={sk ? "Rozdané zľavy" : "Discounts given"}
            value={given.length}
            detail={sk ? "od januára" : "since January"}
          />
          <Stat
            label={sk ? "Využité zľavy" : "Discounts used"}
            value={used.length}
            detail={percent(used.length, given.length)}
          />
          <Stat
            label={sk ? "Objednávky so zľavou" : "Orders with a discount"}
            value={money(result.cents, locale)}
            detail={
              sk
                ? plural(
                    result.orders,
                    "objednávka od januára",
                    "objednávky od januára",
                    "objednávok od januára",
                  )
                : plural(
                    result.orders,
                    "order since January",
                    "orders since January",
                  )
            }
          />
          <Stat
            label={sk ? "Zľavy nás stáli" : "Discounts cost us"}
            value={money(result.cost, locale)}
            detail={sk ? "od januára" : "since January"}
          />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
            <Card
              title={
                sk
                  ? "Od doručenia po ďalšiu objednávku"
                  : "From delivery to the next order"
              }
            >
              <ul className="grid gap-3">
                {steps.map(([label, count, detail]) => (
                  <li
                    key={label}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[11rem_minmax(0,1fr)_9rem]"
                  >
                    <span className="font-semibold">{label}</span>
                    <span className="flex items-center gap-2 max-sm:col-span-2 max-sm:row-start-2">
                      <span
                        aria-hidden
                        className="h-5 rounded-r bg-[var(--action)]"
                        style={{ width: (count / widest) * 85 + "%" }}
                      />
                      <strong className="tabular-nums">{count}</strong>
                    </span>
                    <span className="text-sm text-[var(--muted)]">
                      {detail}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title={sk ? "Posledné zľavy" : "Latest discounts"}>
              {discounts.length ? (
                <ul className="divide-y divide-[var(--line)]">
                  {discounts.map((entry) => (
                    <li
                      key={entry.orderId}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5"
                    >
                      <span>
                        {entry.percent} % {sk ? "za objednávku " : "for order "}
                        {orderLink(entry.orderId, entry.reference)}
                      </span>
                      <span className="text-[var(--muted)]">
                        {entry.redeemedBy ? (
                          <>
                            {sk ? "využitá v " : "used in "}
                            {orderLink(
                              entry.redeemedBy,
                              entry.redeemedReference ?? "",
                            )}
                          </>
                        ) : sk ? (
                          "čaká na využitie"
                        ) : (
                          "not used yet"
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{sk ? "Zatiaľ žiadne." : "None yet."}</p>
              )}
            </Card>
          </div>
          <Card title={sk ? "Nastavenie odmeny" : "Reward"}>
            <RewardForm
              key={revisionOf(changes, "reward")}
              value={reward}
              revision={revisionOf(changes, "reward")}
              used={result.eligible}
              locale={locale}
            />
          </Card>
        </div>
      </div>
    );
  }

  return (
    <Container className="w-full" mt="5">
      <PageHeading title={t("title")}>
        {view === "overview" && (
          <Action asChild>
            <a href="/api/staff/feedback" download>
              {sk ? "Exportovať" : "Export"}
            </a>
          </Action>
        )}
      </PageHeading>
      <nav className="tabs mt-4" aria-label={t("title")}>
        {tab("answers", sk ? "Odpovede" : "Responses")}
        {tab("overview", sk ? "Prehľad" : "Overview")}
        {tab("website", sk ? "Na webe" : "On the website")}
        {tab("rewards", sk ? "Odmeny" : "Rewards")}
      </nav>
      {await { answers, overview, website, rewards }[view]()}
    </Container>
  );
}

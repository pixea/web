import { can, assignedRoles } from "@/lib/acl";
import { Action, Card, PageHeading, Status } from "@/components/workspace-ui";
import StaffNote from "@/components/staff-note";
import { Link } from "@/i18n/navigation";
import type { Locales } from "@/i18n/locales";
import { copy, money } from "@/shop/copy";
import { customerDetail, lateDays } from "@/shop/customers";
import { orderList } from "@/shop/order-list";
import { readPreferences } from "@/shop/settings/preferences";
import { readNote } from "@/shop/staff-note";
import DeleteUser from "./delete";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { users, customerPrices } from "@/db/schema";
import { betaMember } from "@/mcp/oauth";
import UserForm from "./form";
import Prices from "./prices";

const UserEditPage = async ({
  params,
}: {
  params: Promise<{ id: string }>;
}) => {
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const session = await auth();
  if (!can(session?.user, "backOffice")) {
    redirect(`/auth?redirect=${encodeURIComponent(`/${locale}/users`)}`);
  }

  const t = await getTranslations("Users");
  const role = await getTranslations("Header.role");

  const { id } = await params;
  const account = await getDb().query.users.findFirst({
    where: eq(users.id, id),
    columns: { cart: false, role: false },
  });

  if (!account) {
    redirect("/users");
  }

  const { emailVerified, created, ...user } = account;
  const db = getDb().$client;
  const [{ totals, favourite, studio }, recent, note, preferences] =
    await Promise.all([
      customerDetail(db, id),
      orderList(db, { tab: "any", customer: id }, locale, { size: 5 }),
      readNote(db, { user: id }),
      readPreferences(db),
    ]);
  const prices = await getDb()
    .select({
      productId: customerPrices.productId,
      percent: customerPrices.percent,
      revision: customerPrices.revision,
    })
    .from(customerPrices)
    .where(eq(customerPrices.userId, id));
  const products = await getDb().query.products.findMany();
  const active = products.filter(
    (p) =>
      (emailVerified && p.status === "active") ||
      prices.some((rate) => rate.productId === p.id),
  );
  const roles = assignedRoles(user.roles);
  const name = user.name || user.email || t("edit");
  const since = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "Europe/Bratislava",
  }).format(new Date(totals.first ?? created));
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Europe/Bratislava",
  });
  const stats = [
    {
      label: sk ? "Všetky objednávky" : "All orders",
      value: totals.orders,
      hint: totals.first
        ? (sk ? "prvá: " : "first: ") + since
        : sk
          ? "zatiaľ žiadna"
          : "none yet",
    },
    {
      label: sk ? "Zaplatil spolu" : "Paid in total",
      value: money(totals.paid, locale),
      hint: favourite
        ? (sk ? "najčastejšie " : "mostly ") + favourite[locale]
        : undefined,
    },
    {
      label: sk ? "Priemerná objednávka" : "Average order",
      value: totals.paidOrders
        ? money(Math.round(totals.paid / totals.paidOrders), locale)
        : "—",
      hint: sk ? "zo zaplatených" : "of those paid",
    },
    {
      label: sk ? "Ešte má zaplatiť" : "Still to pay",
      value: money(totals.owed, locale),
      tone: totals.late ? "danger" : totals.owed ? "waste" : undefined,
      hint: totals.late
        ? sk
          ? `${money(totals.late, locale)} čaká dlhšie ako ${lateDays} dní`
          : `${money(totals.late, locale)} over ${lateDays} days late`
        : totals.owed
          ? sk
            ? "čakáme na platbu"
            : "waiting for payment"
          : sk
            ? "všetko je uhradené"
            : "all paid",
    },
  ];
  return (
    <Container className="w-full" mt="5">
      <PageHeading
        title={name}
        back={{ href: "/users", label: t("title") }}
        status={
          <Status tone={roles.length > 1 ? "info" : "quiet"}>
            {roles
              .filter((key) => key !== "customer" || roles.length === 1)
              .map((key) => role(key))
              .join(" · ")}
          </Status>
        }
        lead={user.name && user.email}
      >
        <DeleteUser id={id} name={name} />
        {user.email && (
          <Action kind="main" asChild>
            <Link
              prefetch={false}
              href={{
                pathname: "/orders/messages",
                query: { write: "1", to: id },
              }}
            >
              {sk ? "Napísať" : "Write"}
            </Link>
          </Action>
        )}
      </PageHeading>
      <dl className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(({ label, value, hint, tone }) => (
          <div
            key={label}
            className="card !gap-1 !p-4"
            data-tone={tone ?? "quiet"}
          >
            <dt className="text-sm text-[var(--muted)]">{label}</dt>
            <dd className="text-xl font-bold tabular-nums sm:text-2xl">
              {value}
            </dd>
            {hint && (
              <dd className="text-sm text-[var(--muted)] [overflow-wrap:anywhere]">
                {hint}
              </dd>
            )}
          </div>
        ))}
      </dl>
      <div className="my-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 gap-5">
          <Card title={sk ? "Posledné objednávky" : "Latest orders"}>
            {recent.rows.length ? (
              <ul>
                {recent.rows.map((order) => (
                  <li
                    key={order.id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--line)] py-3"
                  >
                    <div className="min-w-0 flex-1 basis-40">
                      <Link
                        prefetch={false}
                        className="text-link font-semibold tabular-nums"
                        href={{
                          pathname: "/orders/[id]",
                          params: { id: order.id },
                        }}
                      >
                        #{order.reference}
                      </Link>
                      <span className="block text-sm text-[var(--muted)]">
                        {[
                          date.format(new Date(order.created)),
                          order.pieces + " × " + order.product,
                        ].join(" · ")}
                      </span>
                    </div>
                    <div className="grid justify-items-end gap-x-4 xs:flex xs:items-center">
                      {order.cancelled ? (
                        <Status>{sk ? "Zrušená" : "Cancelled"}</Status>
                      ) : (
                        <span className="stage" data-stage={order.status}>
                          {copy[locale].status[order.status]}
                        </span>
                      )}
                      <strong className="tabular-nums">
                        {money(order.total, locale)}
                      </strong>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[var(--muted)]">
                {sk ? "Zatiaľ nič neobjednal." : "No orders yet."}
              </p>
            )}
            {recent.next && (
              <Link
                prefetch={false}
                className="text-link"
                href={{
                  pathname: "/orders",
                  query: { stage: "any", customer: id },
                }}
              >
                {sk
                  ? `Zobraziť všetkých ${totals.orders}`
                  : `Show all ${totals.orders}`}
              </Link>
            )}
          </Card>
          <Prices
            key={"prices" + id}
            user={id}
            products={active}
            prices={prices}
            verified={!!emailVerified}
            limits={preferences.margin}
          />
          <section id="profile">
            <h2>{sk ? "Účet a údaje" : "Account and details"}</h2>
            <UserForm
              key={id}
              user={{ ...user, roles }}
              verified={!!emailVerified}
              mcpBeta={await betaMember({ ...user, verified: !!emailVerified })}
            />
          </section>
        </div>
        <aside className="grid min-w-0 gap-5">
          <StaffNote key={"note" + id} subject={{ user: id }} note={note} />
          {studio && (
            <Card title={sk ? "Štúdio" : "Studio"}>
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 [&>dd]:text-right [&>dd]:font-semibold [&>dd]:tabular-nums">
                <dt>{sk ? "Galérie" : "Galleries"}</dt>
                <dd>{studio.galleries}</dd>
                <dt>{sk ? "Fotky" : "Photos"}</dt>
                <dd>{studio.photos.toLocaleString(locale)}</dd>
                <dt>{sk ? "Zaberajú" : "Storage"}</dt>
                <dd>
                  {(studio.bytes / 1e9).toLocaleString(locale, {
                    maximumFractionDigits: 1,
                  })}{" "}
                  GB
                </dd>
              </dl>
            </Card>
          )}
        </aside>
      </div>
    </Container>
  );
};

export default UserEditPage;

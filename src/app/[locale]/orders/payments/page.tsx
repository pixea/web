import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Container } from "@radix-ui/themes";
import { auth } from "@/auth";
import { TimeAgo } from "@/components/time-ago";
import { Action, Card, PageHeading, Status } from "@/components/workspace-ui";
import getDb from "@/db";
import { Link } from "@/i18n/navigation";
import { can } from "@/lib/acl";
import { money } from "@/shop/copy";
import {
  canRemind,
  isLate,
  paymentOverview,
  sameAmount,
} from "@/shop/payments";
import { findOrder } from "@/shop/transfer-actions";
import { history } from "@/shop/transfer-review";
import { reason } from "@/shop/transfer-reason";
import { bankMovements } from "@/db/schema";
import { inArray } from "drizzle-orm";
import Assign from "./assign";
import ReadBank from "./read-bank";
import Remind from "./remind";

const clock = () => Date.now();

export default async function Payments() {
  if (!can((await auth())?.user, "backOffice")) notFound();
  const sk = (await getLocale()) === "sk";
  const locale = sk ? "sk" : "en";
  const db = getDb();
  const { assign, unpaid, owed, recent, synced } = await paymentOverview(
    db.$client,
  );
  const now = clock();
  const decisions = assign.length
    ? await db.query.bankMovements.findMany({
        where: inArray(
          bankMovements.id,
          assign.map(({ id }) => id),
        ),
      })
    : [];
  const tasks = await Promise.all(
    assign.map(async (movement) => {
      const same =
        movement.reason === "unknown" && movement.currency === "EUR"
          ? await sameAmount(db.$client, movement.cents, movement.sender)
          : { references: [], named: null };
      const fit =
        same.references.length === 1 ? same.references[0] : same.named;
      const record = decisions.find(({ id }) => id === movement.id);
      return {
        ...movement,
        same,
        version: record ? history(record).length : 0,
        byName: !!same.named,
        // Only one order fits, and the bank rules agree with it.
        target: fit ? await findOrder(movement.id, fit) : null,
      };
    }),
  );
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Europe/Bratislava",
  });
  const amount = (cents: number, currency = "EUR") =>
    currency === "EUR"
      ? money(cents, locale)
      : new Intl.NumberFormat(locale, { style: "currency", currency }).format(
          cents / 100,
        );
  const order = (id: string, reference: string) => (
    <Link
      prefetch={false}
      className="text-link font-semibold"
      href={{ pathname: "/orders/[id]", params: { id } }}
    >
      {reference}
    </Link>
  );
  return (
    <Container className="w-full" mt="5">
      <PageHeading
        title={sk ? "Platby" : "Payments"}
        lead={
          synced ? (
            <>
              {sk ? "Účet načítaný " : "Bank account read "}
              <TimeAgo date={synced} />
            </>
          ) : sk ? (
            "Bankový účet sa zatiaľ nenačítava."
          ) : (
            "The bank account isn’t being read yet."
          )
        }
      >
        {synced && <ReadBank sk={sk} />}
      </PageHeading>
      <div className="my-5 grid gap-5">
        {tasks.length > 0 && (
          <Card
            id="assign"
            tone="task"
            title={
              sk
                ? "Ku ktorej objednávke patrí prevod?"
                : "Which order is this transfer for?"
            }
          >
            <ul>
              {tasks.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-[var(--line)] py-4"
                >
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="text-lg">
                      <strong className="tabular-nums">
                        {amount(item.cents, item.currency)}
                      </strong>{" "}
                      {date.format(new Date(item.booked))}
                      {", "}
                      {item.reference
                        ? (sk ? "variabilný symbol " : "reference ") +
                          item.reference
                        : sk
                          ? "bez variabilného symbolu"
                          : "no payment reference"}
                      {item.sender && (sk ? ", od " : ", from ") + item.sender}
                    </p>
                    <p className="text-[0.9375rem]">
                      {item.target && item.byName
                        ? sk
                          ? `Suma aj meno sedia s objednávkou ${item.target.reference}, ${item.target.email}.`
                          : `The amount and the name fit order ${item.target.reference}, ${item.target.email}.`
                        : item.target
                          ? sk
                            ? `Rovnakú sumu čaká iba objednávka ${item.target.reference}, ${item.target.email}.`
                            : `Only order ${item.target.reference} waits for this amount, ${item.target.email}.`
                          : item.same.references.length > 1
                            ? sk
                              ? "Rovnakú sumu čaká viac objednávok."
                              : "Several orders wait for this amount."
                            : reason(item.reason, sk)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <Action asChild>
                      <Link
                        prefetch={false}
                        href={{
                          pathname: "/orders/transfers",
                          query: { id: item.id },
                        }}
                      >
                        {item.target
                          ? sk
                            ? "Vybrať inú"
                            : "Choose another"
                          : sk
                            ? "Vyriešiť"
                            : "Resolve"}
                      </Link>
                    </Action>
                    {item.target && (
                      <Assign
                        id={item.id}
                        version={item.version}
                        target={{
                          id: item.target.id,
                          reference: item.target.reference,
                          revision: item.target.revision,
                          total: item.target.total,
                        }}
                        sk={sk}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card
          id="unpaid"
          title={sk ? "Nezaplatené objednávky" : "Unpaid orders"}
          action={
            owed.orders > 0 && (
              <strong className="text-lg tabular-nums">
                {(sk ? "Spolu " : "Total ") + amount(owed.cents)}
              </strong>
            )
          }
        >
          {unpaid.length ? (
            <ul>
              {unpaid.map((item) => {
                const late =
                  item.payment === "transfer" && isLate(item.created, now);
                return (
                  <li
                    key={item.id}
                    className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1 border-t border-[var(--line)] py-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.5fr)_7rem_8.5rem]"
                  >
                    <div className="min-w-0">
                      {order(item.id, item.reference)}
                      <span className="block text-[0.9375rem] [overflow-wrap:anywhere]">
                        {item.email}
                      </span>
                    </div>
                    <div className="max-md:col-span-2 max-md:row-start-2">
                      <span className="flex flex-wrap items-center gap-x-3">
                        {item.payment === "transfer"
                          ? sk
                            ? "Prevodom"
                            : "By transfer"
                          : sk
                            ? "Dobierkou pri doručení"
                            : "Cash on delivery"}
                        {item.checking ? (
                          <Status tone="info">
                            {sk ? "Prevod sa kontroluje" : "Transfer in review"}
                          </Status>
                        ) : (
                          late && (
                            <Status tone="danger">
                              {sk ? "Mešká" : "Overdue"}
                            </Status>
                          )
                        )}
                      </span>
                      <span className="text-[0.9375rem] text-[var(--muted)]">
                        {sk ? "objednané " : "ordered "}
                        <TimeAgo date={item.created} />
                        {item.reminded && (
                          <>
                            {sk ? ", pripomenuté " : ", reminded "}
                            <TimeAgo date={item.reminded} />
                          </>
                        )}
                      </span>
                    </div>
                    <strong className="text-right tabular-nums max-md:col-start-2 max-md:row-start-1">
                      {amount(item.total)}
                    </strong>
                    {canRemind(item, now) && (
                      <div className="flex justify-end max-md:col-span-2">
                        <Remind
                          id={item.id}
                          reference={item.reference}
                          email={item.email}
                          sk={sk}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>{sk ? "Všetko je zaplatené." : "Everything is paid."}</p>
          )}
          {owed.orders > unpaid.length && (
            <Link
              className="text-link"
              href={{
                pathname: "/orders",
                query: { stage: "any", payment: "unpaid" },
              }}
            >
              {(sk ? "Zobraziť všetkých " : "Show all ") + owed.orders}
            </Link>
          )}
        </Card>
        <Card title={sk ? "Posledné pohyby na účte" : "Latest bank movements"}>
          {recent.length ? (
            <ul>
              {recent.map((item) => (
                <li
                  key={item.id}
                  className="grid min-h-12 grid-cols-[1fr_auto] items-center gap-x-5 border-t border-[var(--line)] py-2 sm:grid-cols-[9rem_1fr_auto]"
                >
                  <time dateTime={item.booked}>
                    {date.format(new Date(item.booked))}
                  </time>
                  <div className="max-sm:col-span-2 max-sm:row-start-2">
                    {item.orderId && item.reference
                      ? order(item.orderId, item.reference)
                      : sk
                        ? "Bez objednávky"
                        : "No order"}
                    {item.sender && (
                      <span className="block text-[0.9375rem] text-[var(--muted)] [overflow-wrap:anywhere]">
                        {item.sender}
                      </span>
                    )}
                    {item.reason !== "matched" && (
                      <span className="ml-3 text-[0.9375rem] text-[var(--muted)]">
                        {item.reason === "refund"
                          ? sk
                            ? "Vrátená platba"
                            : "Refund"
                          : reason(item.reason, sk)}
                      </span>
                    )}
                  </div>
                  <strong className="text-right tabular-nums">
                    {amount(item.cents, item.currency)}
                  </strong>
                </li>
              ))}
            </ul>
          ) : (
            <p>{sk ? "Zatiaľ nič neprišlo." : "Nothing has come yet."}</p>
          )}
        </Card>
      </div>
    </Container>
  );
}

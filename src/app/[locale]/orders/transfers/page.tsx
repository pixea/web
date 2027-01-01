import { can } from "@/lib/acl";
import { eq } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { history } from "@/shop/transfer-review";
import { notFound } from "next/navigation";
import StaffHeading from "../heading";
import { ArrowRightIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import LinkPayment from "./link-payment";
import ReviewForm from "./review-form";
import { auth } from "@/auth";
import getDb from "@/db";
import { bankMovements } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { reason } from "@/shop/transfer-reason";

export default async function TransferReview({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  if (!can((await auth())?.user, "backOffice")) notFound();
  const { id } = await searchParams;
  if (!id || typeof id !== "string") notFound();
  const record = await getDb().query.bankMovements.findFirst({
    where: eq(bankMovements.id, id),
  });
  if (!record || (record.reason === "matched" && !record.reviewer)) notFound();
  const sk = (await getLocale()) === "sk";
  const { cents, currency, booked, orderId, reference, reviewed } = record;
  const entries = history(record);
  const stamp = new Intl.DateTimeFormat(sk ? "sk" : "en", {
    timeZone: "Europe/Bratislava",
    dateStyle: "medium",
    timeStyle: "short",
  });
  const number = new Intl.NumberFormat(sk ? "sk" : "en", {
    style: "currency",
    currency,
  });
  const date = new Intl.DateTimeFormat(sk ? "sk" : "en", {
    timeZone: "Europe/Bratislava",
    dateStyle: "medium",
  });
  return (
    <section className="my-5 w-full max-w-[1136px]">
      <StaffHeading
        back={{
          href: "/orders/attention",
          label: sk ? "Na riešenie" : "Needs attention",
        }}
        title={
          record.reason === "matched"
            ? sk
              ? "Priradený prevod"
              : "Linked transfer"
            : reason(record.reason, sk)
        }
      />
      <dl className="mt-6 mb-3 divide-y divide-gray-6 border-y border-gray-6 tabular-nums">
        {[
          [sk ? "Suma" : "Amount", number.format(cents / 100)],
          [sk ? "Dátum zaúčtovania" : "Booked", date.format(new Date(booked))],
          [sk ? "Pohyb" : "Movement", id],
          [sk ? "Variabilný symbol" : "Payment reference", reference || "—"],
        ].map(([key, value]) => (
          <div
            className="grid grid-cols-[auto_1fr] items-center gap-5 py-3 first:text-lg first:font-semibold"
            key={key}
          >
            <dt className="text-gray-11">{key}</dt>
            <dd className="break-all text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {orderId && (
        <Link
          href={{ pathname: "/orders/[id]", params: { id: orderId } }}
          className="inline-flex items-center gap-1 py-1 font-medium text-blue-11 hover:underline"
        >
          {sk ? "Otvoriť objednávku" : "Open order"}{" "}
          <ArrowRightIcon className="size-4" />
        </Link>
      )}
      {entries.length > 0 && (
        <ol className="mt-4 grid gap-4" aria-live="polite">
          {entries.map((note, index) => (
            <li key={index} className="border-s-2 border-gray-6 ps-3">
              {note.kind !== "note" && (
                <strong
                  role="status"
                  className="flex items-center gap-1.5 text-green-11"
                >
                  <CheckCircleIcon className="size-5" aria-hidden />
                  {note.kind === "link"
                    ? sk
                      ? "Platba priradená"
                      : "Payment linked"
                    : sk
                      ? "Kontrola uzavretá"
                      : "Review closed"}
                </strong>
              )}
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                {note.kind === "link"
                  ? sk
                    ? "Ručné priradenie podľa čísla objednávky " + note.text
                    : "Manually matched by order number " + note.text
                  : note.text}
              </p>
              {note.at && (
                <time dateTime={note.at} className="text-sm text-gray-11">
                  {stamp.format(new Date(note.at))}
                </time>
              )}
            </li>
          ))}
        </ol>
      )}
      {!reviewed &&
        record.source === "fio" &&
        record.reason === "unknown" &&
        record.currency === "EUR" &&
        record.cents > 0 &&
        process.env.PIXEA_ENVIRONMENT === "production" &&
        process.env.PIXEA_FIO_MODE === "match" && (
          <LinkPayment
            key={entries.length}
            id={id}
            sk={sk}
            version={entries.length}
          />
        )}
      {!reviewed && <ReviewForm id={id} version={entries.length} sk={sk} />}
    </section>
  );
}

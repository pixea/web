import { and, eq, isNull, ne } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import StaffHeading from "../heading";
import { ArrowRightIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import { Button, TextArea } from "@radix-ui/themes";
import { auth } from "@/auth";
import getDb from "@/db";
import { bankMovements } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { reason } from "./reason";

async function review(id: string, data: FormData) {
  "use server";
  const user = (await auth())?.user;
  const decision = data.get("decision");
  if (
    user?.role !== "admin" ||
    !user.id ||
    typeof decision !== "string" ||
    !decision.trim() ||
    decision.length > 500
  )
    return;
  await getDb()
    .update(bankMovements)
    .set({
      reviewed: new Date().toISOString(),
      decision: decision.trim(),
      reviewer: user.id,
    })
    .where(
      and(
        eq(bankMovements.id, id),
        isNull(bankMovements.reviewed),
        ne(bankMovements.reason, "matched"),
      ),
    );
  revalidatePath("/[locale]/orders", "layout");
}

export default async function TransferReview({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  if ((await auth())?.user.role !== "admin") notFound();
  const { id } = await searchParams;
  if (!id || typeof id !== "string") notFound();
  const record = await getDb().query.bankMovements.findFirst({
    where: eq(bankMovements.id, id),
  });
  if (!record || record.reason === "matched") notFound();
  const sk = (await getLocale()) === "sk";
  const { cents, currency, booked, orderId, reference, decision } = record;
  const number = new Intl.NumberFormat(sk ? "sk" : "en", {
    style: "currency",
    currency,
  });
  const date = new Intl.DateTimeFormat(sk ? "sk" : "en", {
    timeZone: "Europe/Bratislava",
    dateStyle: "medium",
  });
  return (
    <section className="w-full max-w-xl my-5">
      <StaffHeading
        back={{
          href: "/orders/attention",
          label: sk ? "Na riešenie" : "Needs attention",
        }}
        title={reason(record.reason, sk)}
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
      {decision ? (
        <div role="status" className="mt-6">
          <strong className="flex items-center gap-1.5 text-green-11">
            <CheckCircleIcon className="size-5" />
            {sk ? "Skontrolované" : "Reviewed"}
          </strong>
          <p className="break-words">{decision}</p>
        </div>
      ) : (
        <form action={review.bind(null, id)} className="grid gap-3 mt-6">
          <label className="grid gap-2 font-medium">
            {sk ? "Výsledok kontroly" : "Review decision"}
            <TextArea
              size="3"
              required
              name="decision"
              maxLength={500}
              rows={3}
            />
          </label>
          <p className="text-sm text-gray-11">
            {sk
              ? "Uložením uzavriete kontrolu. Stav úhrady sa nezmení."
              : "Saving closes this review. The payment status stays unchanged."}
          </p>
          <Button size="3" type="submit" className="justify-self-start">
            {sk ? "Uložiť rozhodnutie" : "Save decision"}
          </Button>
        </form>
      )}
    </section>
  );
}

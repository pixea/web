import { and, eq, isNull, ne } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { Button, TextArea } from "@radix-ui/themes";
import { auth } from "@/auth";
import getDb from "@/db";
import { bankMovements } from "@/db/schema";
import { Link } from "@/i18n/routing";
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
      <Link href="/orders/attention" className="text-blue-11 hover:underline">
        ← {sk ? "Na riešenie" : "Needs attention"}
      </Link>
      <h1 className="font-semibold text-3xl mt-6">
        {reason(record.reason, sk)}
      </h1>
      <dl className="my-6 grid grid-cols-[auto_1fr] gap-x-5 gap-y-3">
        {[
          [sk ? "Suma" : "Amount", number.format(cents / 100)],
          [sk ? "Dátum zaúčtovania" : "Booked", date.format(new Date(booked))],
          [sk ? "Pohyb" : "Movement", id],
          [sk ? "Variabilný symbol" : "Payment reference", reference || "—"],
        ].map(([key, value]) => (
          <div className="contents" key={key}>
            <dt className="text-gray-11">{key}</dt>
            <dd className="break-all font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {orderId && (
        <Link
          href={{ pathname: "/orders/[id]", params: { id: orderId } }}
          className="text-blue-11 underline underline-offset-4"
        >
          {sk ? "Otvoriť objednávku" : "Open order"}
        </Link>
      )}
      {decision ? (
        <div role="status" className="mt-6">
          <strong>{sk ? "Skontrolované" : "Reviewed"}</strong>
          <p className="break-words">{decision}</p>
        </div>
      ) : (
        <form action={review.bind(null, id)} className="grid gap-3 mt-6">
          <label className="grid gap-2 font-medium">
            {sk ? "Výsledok kontroly" : "Review decision"}
            <TextArea required name="decision" maxLength={500} rows={3} />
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

import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Button } from "@radix-ui/themes";
import { eq } from "drizzle-orm";
import { z } from "zod";
import db from "@/db";
import { feedback } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import { labels } from "@/shop/labels";
import { Receipt } from "@/shop/receipt";
import { readOrder } from "@/shop/orders";
import { rewardFor } from "@/shop/model";

export default async function OrderReceipt({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const order = await readOrder(id);
  if (!order) notFound();
  const locale = (await getLocale()) as Locales,
    t = labels[locale];
  const response = await db().query.feedback.findFirst({
    where: eq(feedback.orderId, id),
  });
  async function respond(form: FormData) {
    "use server";
    const current = await readOrder(id);
    if (current?.status !== "delivered") return;
    const settings = await db().query.settings.findFirst();
    const rating = z.coerce
      .number()
      .int()
      .min(1)
      .max(5)
      .parse(form.get("rating"));
    const message = z.string().trim().max(2000).parse(form.get("message"));
    const percent = settings ? rewardFor(settings.reward, current.total) : 0;
    await db()
      .insert(feedback)
      .values({ orderId: id, email: current.email, rating, message, percent })
      .onConflictDoNothing();
    revalidatePath("/" + locale + "/receipt/" + id);
  }
  return (
    <div className="shop max-w-5xl">
      <Receipt order={order} locale={locale} />
      {response ? (
        <div className="shop-panel">
          {t.thanks}{" "}
          {response.percent > 0 && !response.redeemedBy && (
            <p>
              {response.percent}% {t.reward}
            </p>
          )}
        </div>
      ) : (
        order.status === "delivered" && (
          <form className="shop-panel" action={respond}>
            <h2>{t.ask}</h2>
            <div className="flex flex-wrap gap-4">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n}>
                  <input type="radio" name="rating" value={n} required />
                  {n} ★
                </label>
              ))}
            </div>
            <textarea aria-label={t.feedback} name="message" maxLength={2000} />
            <Button>{t.feedback}</Button>
          </form>
        )
      )}
    </div>
  );
}

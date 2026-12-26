import { enabled, requests } from "@/shop/corrections/records";
import CorrectionPanel from "@/components/corrections/panel";
import { eq } from "drizzle-orm";
import { getLocale, getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import Image from "next/image";
import { Button, TextArea } from "@radix-ui/themes";
import QRCode from "qrcode";
import { auth } from "@/auth";
import getDb from "@/db";
import { feedback } from "@/db/schema";
import { Link, getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { copy, money } from "@/shop/copy";
import { personalOrder } from "@/shop/orders";
import Transfer from "./transfer";
import { payCode } from "@/shop/payment";
import { PrintPair } from "@/components/print-pair";
import RewardLine from "@/components/reward-line";
import { rewardTestsEnabled, saveResponse } from "@/shop/rewards";
import { SupportLinks } from "@/components/shop-info";

async function checkPayment(id: string) {
  "use server";
  const order = await personalOrder(id);
  return order?.paid ?? null;
}

async function respond(id: string, form: FormData) {
  "use server";
  const user = (await auth())?.user;
  const response = form.get("response");
  if (
    !user?.verified ||
    !user.id ||
    typeof response !== "string" ||
    !response.trim() ||
    response.length > 2000
  )
    return;
  const order = await personalOrder(id);
  if (order?.status !== "delivered") return;
  await saveResponse(getDb().$client, id, user.id, response);
  revalidatePath("/[locale]/receipt/[id]", "page");
}

export default async function Receipt({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const locale = (await getLocale()) as Locales;
  const t = copy[locale];
  const rewards = await getTranslations("Rewards");
  const order = await personalOrder(id);
  const redirect = getPathname({
    locale,
    href: { pathname: "/receipt/[id]", params: { id } },
  });
  const login = { pathname: "/auth", query: { redirect } } as const;
  if (!order)
    return (
      <p className="my-12 max-w-lg">
        <Link className="text-blue-11 underline" href={login}>
          {t.wrong}
        </Link>
      </p>
    );
  const { snapshot, reference, status, paid } = order;
  const { lines, bank, checkout } = snapshot;
  const amount = money(order.total, locale);
  const qr =
    !paid && bank && checkout.payment === "transfer"
      ? await QRCode.toDataURL(payCode(bank, order.total, reference), {
          margin: 4,
          width: 320,
        })
      : null;
  const complete = status === "delivered";
  const corrections = enabled() ? await requests(id) : [];
  const pending = !complete && corrections[0] && !corrections[0].response;
  const viewer = complete ? (await auth())?.user : undefined;
  const verified = viewer?.verified;
  const answered =
    verified &&
    (await getDb().query.feedback.findFirst({
      columns: { userId: true, percent: true, redeemedBy: true },
      where: eq(feedback.orderId, id),
    }));
  return (
    <article className="w-full max-w-3xl my-6 space-y-6">
      {pending ? (
        <h1 className="text-xl font-semibold">
          {t.order} {reference}
        </h1>
      ) : (
        <header className="flex items-start gap-4 justify-between">
          <div>
            <p className="text-gray-11">
              {t.order} {reference}
            </p>
            <h1 className="text-3xl font-semibold mt-1">{t.status[status]}</h1>
            {!complete && <p className="mt-2">{t.progress[status]}</p>}
          </div>
          {status === "new" && <PrintPair small />}
        </header>
      )}
      <CorrectionPanel order={order} records={corrections} />
      {complete &&
        (answered ? (
          <div role="status" className="space-y-2">
            <p>{t.thanks}</p>
            {rewardTestsEnabled() &&
              answered.percent &&
              answered.userId === viewer?.id && (
                <p className="font-medium text-green-11">
                  {rewards(answered.redeemedBy ? "redeemed" : "earned", {
                    percent: answered.percent,
                  })}
                </p>
              )}
          </div>
        ) : verified ? (
          <form className="grid gap-3" action={respond.bind(null, id)}>
            <label className="grid gap-2">
              {t.progress.delivered}
              <TextArea name="response" rows={3} required maxLength={2000} />
            </label>
            <Button className="justify-self-start" type="submit">
              {t.feedback}
            </Button>
          </form>
        ) : (
          <Link className="text-blue-11 underline" href={login}>
            {t.signIn}
          </Link>
        ))}
      <section className="border-y border-gray-6 py-5 flex flex-wrap gap-5 items-center">
        {qr && (
          <Image
            unoptimized
            width={180}
            height={180}
            src={qr}
            alt="PAY by square"
          />
        )}
        <div className="min-w-0 flex-1 basis-64">
          <h2 role="status" className="text-xl font-semibold">
            {paid
              ? t.received
              : checkout.payment === "collection"
                ? t.due
                : t.transfer}{" "}
            · {amount}
          </h2>
          {qr && bank && (
            <>
              <p className="my-3">{t.instructions}</p>
              <dl className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                {[
                  [t.payee, bank.name],
                  ["IBAN", bank.iban],
                  [t.amount, amount],
                  [t.reference, reference],
                ].map(([key, value]) => (
                  <div className="contents" key={key}>
                    <dt className="text-gray-11">{key}</dt>
                    <dd className="break-all select-all tabular-nums mb-2 sm:mb-0">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
              <Transfer locale={locale} check={checkPayment.bind(null, id)} />
            </>
          )}
        </div>
      </section>
      <div>
        <h2 className="text-xl font-semibold">{t[checkout.delivery]}</h2>
        <p>{snapshot.destination}</p>
      </div>
      <section className="space-y-3">
        {lines.map(
          ({
            item,
            name,
            options,
            quantity,
            perPhoto,
            cents,
            beforeReward,
          }) => (
            <div key={item.id}>
              <p className="flex justify-between gap-4 font-semibold">
                <span>
                  {name[locale]} · {quantity} {perPhoto ? t.pieces : t.sets}
                </span>
                <span>{money(beforeReward ?? cents, locale)}</span>
              </p>
              <p>
                {item.size.dimensions.join(" × ")} mm{" "}
                {options[locale].join(" · ")}
              </p>
              <ul className="text-sm text-gray-11">
                {item.files.items.map((file) => (
                  <li className="break-all" key={file.id}>
                    {file.name}
                    {perPhoto && " × " + file.pieces}
                  </li>
                ))}
              </ul>
            </div>
          ),
        )}
        {snapshot.reward && (
          <RewardLine reward={snapshot.reward} locale={locale} />
        )}
        <p className="flex justify-between">
          {t.delivery}
          <span>{money(snapshot.deliveryFee, locale)}</span>
        </p>
        <p className="flex justify-between">
          {t[checkout.payment]}
          <span>{money(snapshot.paymentFee, locale)}</span>
        </p>
        <p className="flex justify-between border-t border-gray-6 pt-3 font-semibold">
          {t.total}
          <span>{amount}</span>
        </p>
      </section>
      <p>
        {t.help} <SupportLinks orderId={reference} />
      </p>
    </article>
  );
}

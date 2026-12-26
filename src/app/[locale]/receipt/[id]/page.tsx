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
import Transfer, { BankValue } from "./transfer";
import { CheckCircleIcon } from "@heroicons/react/24/outline";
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
  const labels = await getTranslations("Checkout");
  const itemText = await getTranslations("OrderItem");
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
    <article className="my-5 w-full max-w-3xl space-y-7 sm:my-10">
      {pending ? (
        <h1 className="text-xl font-semibold">
          {t.order} {reference}
        </h1>
      ) : (
        <header className="flex items-center gap-3 justify-between">
          <div>
            <p className="text-sm text-gray-11 tabular-nums">
              {t.order} {reference}
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
              {t.status[status]}
            </h1>
            {!complete && (
              <p className="mt-2 text-gray-11">{t.progress[status]}</p>
            )}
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
            <label className="grid gap-2 font-medium">
              {t.progress.delivered}
              <TextArea
                size="3"
                name="response"
                rows={3}
                required
                maxLength={2000}
              />
            </label>
            <Button size="3" className="justify-self-start" type="submit">
              {t.feedback}
            </Button>
          </form>
        ) : (
          <Link className="text-blue-11 underline" href={login}>
            {t.signIn}
          </Link>
        ))}
      {qr && bank ? (
        <section className="rounded-2xl bg-blue-2 p-4 sm:p-6">
          <h2 className="text-xl font-semibold tracking-tight">{t.transfer}</h2>
          <p className="mt-1 text-gray-11">{t.instructions}</p>
          <div className="mt-4 grid items-center gap-4 md:grid-cols-[minmax(0,1fr)_12rem] md:gap-6">
            <Image
              unoptimized
              width={192}
              height={192}
              src={qr}
              alt="PAY by square"
              className="justify-self-center rounded-lg md:col-start-2 md:row-start-1"
            />
            <dl className="grid min-w-0 items-center gap-x-3 gap-y-1 text-base sm:grid-cols-[auto_minmax(0,1fr)]">
              <dt className="text-sm text-gray-11">{t.payee}</dt>
              <dd className="mb-2 select-all font-medium [overflow-wrap:anywhere] sm:mb-0">
                {bank.name}
              </dd>
              <dt className="text-sm text-gray-11">IBAN</dt>
              <dd>
                <BankValue label="IBAN" value={bank.iban} iban />
              </dd>
              <dt className="text-sm text-gray-11">{t.reference}</dt>
              <dd>
                <BankValue label={t.reference} value={reference} />
              </dd>
              <dt className="text-sm text-gray-11">{t.amount}</dt>
              <dd className="select-all text-xl font-semibold tabular-nums">
                {amount}
              </dd>
            </dl>
          </div>
          <Transfer locale={locale} check={checkPayment.bind(null, id)} />
        </section>
      ) : (
        <h2
          role="status"
          className="flex items-center gap-2 rounded-xl bg-gray-2 px-4 py-4 text-lg font-semibold sm:px-5"
        >
          {paid && (
            <CheckCircleIcon className="size-6 shrink-0 text-green-11" />
          )}
          {paid
            ? t.received
            : checkout.payment === "collection"
              ? t.due
              : t.transfer}
          <span className="ml-auto whitespace-nowrap tabular-nums">
            {amount}
          </span>
        </h2>
      )}
      <div className="grid gap-7 md:grid-cols-[minmax(0,1fr)_minmax(0,1.55fr)] md:gap-12">
        <section>
          <h2 className="mb-3 text-xl font-semibold tracking-tight">
            {t.delivery}
          </h2>
          <p className="font-medium">{t[checkout.delivery]}</p>
          <p className="mt-1 text-gray-11 [overflow-wrap:anywhere]">
            {snapshot.destination}
          </p>
        </section>
        <section className="min-w-0 space-y-3 tabular-nums">
          <h2 className="text-xl font-semibold tracking-tight">
            {labels("summary")}
          </h2>
          {lines.map(
            ({
              item,
              name,
              options,
              quantity,
              perPhoto,
              cents,
              beforeReward,
            }) => {
              const files = item.files.items.map((file) => (
                <li className="[overflow-wrap:anywhere]" key={file.id}>
                  {file.name}
                  {perPhoto && " × " + file.pieces}
                </li>
              ));
              return (
                <div key={item.id}>
                  <p className="flex justify-between gap-4 font-medium">
                    <span className="[overflow-wrap:anywhere]">
                      {name[locale]} · {quantity} {perPhoto ? t.pieces : t.sets}
                    </span>
                    <span className="shrink-0">
                      {money(beforeReward ?? cents, locale)}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-gray-11 [overflow-wrap:anywhere]">
                    {item.size.dimensions.join(" × ")} mm{" "}
                    {options[locale].join(" · ")}
                  </p>
                  <ul className="text-sm text-gray-11">{files.slice(0, 4)}</ul>
                  {files.length > 4 && (
                    <details>
                      <summary className="cursor-pointer py-2 text-sm text-blue-11">
                        {itemText("showMore", { count: files.length - 4 })}
                      </summary>
                      <ul className="text-sm text-gray-11">{files.slice(4)}</ul>
                    </details>
                  )}
                </div>
              );
            },
          )}
          {snapshot.reward && (
            <RewardLine reward={snapshot.reward} locale={locale} />
          )}
          <p className="flex justify-between gap-3">
            {t.delivery}
            <span>{money(snapshot.deliveryFee, locale)}</span>
          </p>
          <p className="flex justify-between gap-3">
            {t[checkout.payment]}
            <span>{money(snapshot.paymentFee, locale)}</span>
          </p>
          <p className="flex justify-between border-t border-gray-6 pt-3 text-lg font-semibold">
            {t.total}
            <span>{amount}</span>
          </p>
        </section>
      </div>
      <p className="flex flex-wrap gap-x-2 gap-y-1 border-t border-gray-5 pt-5 text-sm text-gray-11">
        <span>{t.help}</span>
        <span className="inline-flex flex-wrap gap-x-3 gap-y-1">
          <SupportLinks orderId={reference} />
        </span>
      </p>
    </article>
  );
}

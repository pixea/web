import { FieldLabel } from "@/components/field-label";
import { Container } from "@radix-ui/themes";
import { credited } from "@/shop/invoices/ledger";
import Documents from "@/components/invoices/documents";
import { MadeForYou } from "@/components/shop/guarantee";
import { redirect as navigate } from "next/navigation";
import {
  CartExpired,
  hasSharedCart,
  readCart,
  startCart,
  editCart,
} from "@/db/cart";
import {
  endSharingAction,
  leaveSharedCartAction,
} from "@/hooks/useCart/sharing";
import { enabled, requests } from "@/shop/corrections/records";
import CorrectionPanel from "@/components/corrections/panel";
import { getLocale, getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import Image from "next/image";
import QRCode from "qrcode";
import { auth } from "@/auth";
import getDb from "@/db";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { copy, money } from "@/shop/copy";
import { personalOrder, personalPayment } from "@/shop/orders";
import Transfer, { BankValue } from "./transfer";
import { CheckCircleIcon, PhotoIcon } from "@heroicons/react/24/outline";
import { payCode } from "@/shop/payment";
import { ColorStrip } from "@/components/shop/color-strip";
import { OrderSummary, SummaryRow } from "@/components/shop/order-summary";
import { sizeLabel, toSize } from "@/components/shop/print";
import RewardLine from "@/components/reward-line";
import { LinePrice } from "@/components/shop/line-price";
import {
  consentVersion,
  rewardTestsEnabled,
  saveResponse,
} from "@/shop/rewards";
import { feedbackStatus, withdraw } from "@/shop/feedback";
import { SupportLinks } from "@/components/shop-info";
import { OrderConversation } from "@/components/order-conversation";
import { conversation } from "@/shop/conversation";
import Reply from "./reply";

async function checkPayment(id: string) {
  "use server";
  const paid = await personalPayment(id);
  return paid === false && (await credited(getDb().$client, id)) ? null : paid;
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
  if (order?.status !== "delivered" || order.cancelledAt) return;
  const version = form.get("publish");
  if (version !== null && version !== consentVersion()) return;
  const locale = (await getLocale()) as Locales;
  await saveResponse(
    getDb().$client,
    id,
    user.id,
    response,
    typeof version === "string" ? { version, locale } : undefined,
  );
  revalidatePath("/[locale]/orders/feedback", "page");
  revalidatePath("/[locale]/receipt/[id]", "page");
}

async function revoke(id: string) {
  "use server";
  const user = (await auth())?.user;
  if (!user?.verified || !user.id || !(await personalOrder(id))) return;
  await withdraw(getDb().$client, id, user.id);
  revalidatePath("/[locale]/contact", "page");
  revalidatePath("/[locale]/orders/feedback", "page");
  revalidatePath("/[locale]/receipt/[id]", "page");
}

async function cartAccess() {
  const cart = await readCart();
  if (await hasSharedCart())
    return { mode: "joined", id: cart?.access?.id } as const;
  const share = cart?.content.share;
  if (share && share.expires > Date.now())
    return { mode: "sharing", id: share.id } as const;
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
  const feedback = await getTranslations("Feedback");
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
        <Link className="text-link" href={login}>
          {t.wrong}
        </Link>
      </p>
    );
  const { snapshot, reference, status, paid } = order;
  const { lines, bank, checkout } = snapshot;
  const amount = money(order.total, locale);
  const adjusted = !paid && (await credited(getDb().$client, id));
  const qr =
    !order.cancelledAt &&
    !paid &&
    !adjusted &&
    bank &&
    checkout.payment === "transfer"
      ? await QRCode.toDataURL(payCode(bank, order.total, reference), {
          margin: 4,
          width: 320,
        })
      : null;
  const photos = await getTranslations("Retention");
  const expired =
    order.photoExpires !== null &&
    order.photoExpires <= new Date().getTime() &&
    !order.photoHold;
  const access = expired ? await cartAccess() : undefined;
  async function reorder() {
    "use server";
    const original = await personalOrder(id);
    const refresh = () => revalidatePath("/[locale]/receipt/[id]", "page");
    if (
      !original ||
      !original.photoExpires ||
      original.photoExpires > new Date().getTime() ||
      original.photoHold
    )
      return refresh();
    try {
      if (access) {
        const current = await cartAccess();
        if (current?.mode === access.mode && current.id === access.id) {
          if (access.mode === "joined") await leaveSharedCartAction();
          else await endSharingAction(access.id);
        }
        return refresh();
      }
      if (await hasSharedCart()) return refresh();
      const bag = (await readCart()) ?? (await startCart());
      if (bag.access) return refresh();
      await editCart((draft) => {
        if (draft.share && draft.share.expires > new Date().getTime())
          throw new CartExpired();
        for (const { item } of original.snapshot.lines) {
          (draft.items ??= []).push({
            id: crypto.randomUUID(),
            productId: item.productId,
            size: item.size,
            configuration: item.configuration,
            replacementCopies: item.files.items.map(
              (f) => f.pieces ?? item.files.pieces ?? 1,
            ),
            files: { pieces: item.files.pieces, items: [] },
          });
        }
      }, bag.content.id);
    } catch (error) {
      if (error instanceof CartExpired) return refresh();
      throw error;
    }
    navigate(getPathname({ locale, href: "/order" }));
  }
  const complete = !order.cancelledAt && status === "delivered";
  const method =
    complete && checkout.payment === "collection" && locale === "en"
      ? "Cash on delivery"
      : t[checkout.payment];
  const corrections = enabled() ? await requests(id) : [];
  const pending =
    !order.cancelledAt &&
    !complete &&
    corrections[0] &&
    !corrections[0].response;
  const viewer = (await auth())?.user;
  const verified = viewer?.verified;
  const entries = verified ? await conversation(id) : [];
  const sk = locale === "sk";
  const composer = !order.cancelledAt && (
    <Reply id={id} nonce={crypto.randomUUID()} sk={sk} />
  );
  const answered =
    complete &&
    verified &&
    viewer.id &&
    (await feedbackStatus(getDb().$client, id, viewer.id));
  return (
    <Container className="w-full">
      <article className="my-4 space-y-7 sm:my-8">
        {pending ? (
          <h1>
            {t.order} {reference}
          </h1>
        ) : (
          <header className="overflow-hidden rounded-[1.25rem] bg-[var(--surface)]">
            <ColorStrip />
            <div className="p-5 sm:p-7">
              <p className="text-sm tabular-nums text-[var(--muted)]">
                {t.order} {reference}
              </p>
              <h1 className="mt-1">
                {order.cancelledAt
                  ? locale === "sk"
                    ? "Zrušená"
                    : "Cancelled"
                  : t.status[status]}
              </h1>
              {!order.cancelledAt && !complete && (
                <p className="mt-2">{t.progress[status]}</p>
              )}
            </div>
          </header>
        )}
        {!expired && !order.cancelledAt && (
          <CorrectionPanel order={order} records={corrections} />
        )}
        {complete &&
          (answered ? (
            <div role="status" className="space-y-2">
              <p className="font-semibold">{t.thanks}</p>
              {answered.percent &&
              answered.permissionVersion === consentVersion() ? (
                <p>
                  {rewards(answered.redeemed ? "redeemed" : "earned", {
                    percent: answered.percent,
                  })}
                </p>
              ) : null}
              {answered.withdrawnAt ? (
                <p>{feedback("withdrawn")}</p>
              ) : answered.permissionVersion ? (
                <>
                  {answered.excerpt && (
                    <blockquote className="my-4 border-l-2 border-[var(--link)] pl-4 [overflow-wrap:anywhere]">
                      {answered.excerpt}
                    </blockquote>
                  )}
                  <form action={revoke.bind(null, id)}>
                    <button
                      className="text-link inline-flex min-h-11 items-center text-sm"
                      type="submit"
                    >
                      {feedback("withdraw")}
                    </button>
                  </form>
                </>
              ) : (
                <p>{feedback("private")}</p>
              )}
            </div>
          ) : verified ? (
            <form className="grid gap-3" action={respond.bind(null, id)}>
              <label className="grid gap-2 font-semibold">
                <FieldLabel required>{t.progress.delivered}</FieldLabel>
                <textarea
                  className="input font-normal"
                  name="response"
                  rows={3}
                  required
                  maxLength={2000}
                />
              </label>
              <label className="flex items-start gap-3 py-1 text-[0.9375rem]">
                <input
                  type="checkbox"
                  className="mt-0.5 size-5 shrink-0 accent-[var(--link)]"
                  name="publish"
                  value={consentVersion()}
                />
                <span>
                  <FieldLabel required={false}>
                    {feedback("permission")}
                  </FieldLabel>
                  <span className="mt-1 block text-sm text-[var(--muted)]">
                    {!rewardTestsEnabled() && <>{feedback("offer")} </>}
                    {feedback("optional")}{" "}
                    <Link
                      href="/terms"
                      className="underline underline-offset-2"
                    >
                      {feedback("terms")}
                    </Link>
                  </span>
                </span>
              </label>
              <button className="btn btn-main justify-self-start" type="submit">
                {t.feedback}
              </button>
            </form>
          ) : (
            <Link className="text-link" href={login}>
              {t.signIn}
            </Link>
          ))}
        {order.cancelledAt ? null : adjusted ? (
          <section className="panel">
            <h2>{sk ? "Sumu sme upravili" : "We updated the total"}</h2>
            <p className="mt-2">
              {sk
                ? "Pred úhradou sa nám ozvite."
                : "Please contact us before paying."}
            </p>
            <SupportLinks orderId={reference} />
          </section>
        ) : qr && bank ? (
          <section className="panel !bg-[var(--tint)]">
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <h2>{t.transfer}</h2>
              <div className="text-xl">
                <BankValue
                  label={t.amount}
                  value={amount}
                  copyValue={(order.total / 100)
                    .toFixed(2)
                    .replace(".", locale === "sk" ? "," : ".")}
                />
              </div>
            </div>
            <p className="mt-1">{t.instructions}</p>
            <div className="mt-4 grid items-center gap-4 md:grid-cols-[minmax(0,1fr)_12rem] md:gap-6">
              <dl className="grid min-w-0 items-center gap-x-3 gap-y-1 text-base sm:grid-cols-[auto_minmax(0,1fr)]">
                <dt className="text-sm">{t.payee}</dt>
                <dd>
                  <BankValue label={t.payee} value={bank.name} />
                </dd>
                <dt className="text-sm">IBAN</dt>
                <dd>
                  <BankValue label="IBAN" value={bank.iban} iban />
                </dd>
                <dt className="text-sm">{t.reference}</dt>
                <dd>
                  <BankValue label={t.reference} value={reference} />
                </dd>
              </dl>
              <div className="grid justify-items-center gap-1 md:col-start-2 md:row-start-1">
                <Image
                  unoptimized
                  width={192}
                  height={192}
                  src={qr}
                  alt="PAY by square"
                  className="rounded-lg"
                />
                <a
                  href={qr}
                  download={`pixea-${reference}.png`}
                  className="text-link"
                >
                  {t.saveCode}
                </a>
              </div>
            </div>
            <Transfer locale={locale} check={checkPayment.bind(null, id)} />
          </section>
        ) : (
          <h2 role="status" className="panel flex items-center gap-2">
            {paid && (
              <CheckCircleIcon className="size-6 shrink-0 text-green-11" />
            )}
            {paid
              ? t.received
              : !complete && checkout.payment === "collection"
                ? t.due
                : method}
            <span className="ml-auto whitespace-nowrap tabular-nums">
              {paid && order.settledCents
                ? money(order.settledCents, locale)
                : amount}
            </span>
          </h2>
        )}
        <div className="grid items-start gap-x-14 gap-y-7 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-7">
            <section>
              {lines.map(
                ({
                  item,
                  name,
                  options,
                  quantity,
                  perPhoto,
                  cents,
                  beforeReward,
                  customerPercent,
                }) => {
                  const files = item.files.items.map((file) => (
                    <li className="[overflow-wrap:anywhere]" key={file.id}>
                      {file.name}
                      {perPhoto && " × " + file.pieces}
                    </li>
                  ));
                  return (
                    <div
                      key={item.id}
                      className="border-b border-[var(--line)] py-4 first:pt-0"
                    >
                      <div className="flex justify-between gap-4">
                        <h2 className="[overflow-wrap:anywhere]">
                          {name[locale]} · {quantity}{" "}
                          {perPhoto ? t.pieces : t.sets}
                        </h2>
                        <strong className="shrink-0 text-lg tabular-nums">
                          <LinePrice
                            locale={locale}
                            cents={cents}
                            before={beforeReward}
                            percent={customerPercent}
                          />
                        </strong>
                      </div>
                      <p className="text-sm text-[var(--muted)] [overflow-wrap:anywhere]">
                        {[
                          sizeLabel(toSize(item.size.dimensions), locale) +
                            " cm",
                          ...options[locale],
                        ].join(" · ")}
                      </p>
                      <ul className="mt-1.5 text-sm">{files.slice(0, 4)}</ul>
                      {files.length > 4 && (
                        <details>
                          <summary className="text-link !list-item cursor-pointer py-2.5 text-sm">
                            {itemText("showMore", { count: files.length - 4 })}
                          </summary>
                          <ul className="text-sm">{files.slice(4)}</ul>
                        </details>
                      )}
                    </div>
                  );
                },
              )}
            </section>
            <section>
              <h2>{t.delivery}</h2>
              <p>{t[checkout.delivery]}</p>
              <p className="text-[var(--muted)] [overflow-wrap:anywhere]">
                {snapshot.destination}
              </p>
            </section>
          </div>
          <OrderSummary
            title={labels("summary")}
            rows={
              <>
                <SummaryRow
                  label={t.products}
                  price={money(
                    lines.reduce(
                      (sum, line) => sum + (line.beforeReward ?? line.cents),
                      0,
                    ),
                    locale,
                  )}
                />
                {snapshot.reward && (
                  <RewardLine
                    reward={snapshot.reward}
                    locale={locale}
                    accepted
                  />
                )}
                <SummaryRow
                  label={t.delivery}
                  price={money(snapshot.deliveryFee, locale)}
                />
                <SummaryRow
                  label={
                    !snapshot.paymentFee || checkout.payment === "transfer"
                      ? method
                      : locale === "sk"
                        ? "Poplatok za dobierku"
                        : "Cash on delivery fee"
                  }
                  price={money(snapshot.paymentFee, locale)}
                />
              </>
            }
            total={[t.total, amount]}
          />
        </div>
        {verified ? (
          <Documents order={order} locale={locale} />
        ) : (
          checkout.billing && (
            <Link
              id="documents"
              className="text-link"
              href={{
                pathname: "/auth",
                query: { redirect: redirect + "#documents" },
              }}
            >
              {sk
                ? "Overiť e-mail a zobraziť doklady"
                : "Verify your email to view documents"}
            </Link>
          )
        )}
        {expired && (
          <section
            id="reorder"
            className="panel scroll-mt-24 flex flex-wrap items-center gap-4"
          >
            <span className="grid size-16 shrink-0 place-items-center rounded-lg border border-dashed border-[var(--line)] text-[var(--muted)]">
              <PhotoIcon aria-hidden className="size-7" />
            </span>
            <div className="min-w-0 flex-[1_1_16rem]">
              <h2>{photos("goneTitle")}</h2>
              <p className="mt-1">{photos(access?.mode ?? "gone")}</p>
            </div>
            <form action={reorder}>
              <button type="submit" className="btn btn-main">
                {photos(
                  access?.mode === "joined" ? "own" : access ? "stop" : "again",
                )}
              </button>
            </form>
          </section>
        )}
        {!verified && !order.cancelledAt ? (
          <Link
            className="text-link"
            href={{
              pathname: "/auth",
              query: { redirect: redirect + "#conversation" },
            }}
          >
            {sk
              ? "Overiť e-mail a napísať do predajne"
              : "Verify your email to message the shop"}
          </Link>
        ) : entries.length || composer ? (
          <section
            id="conversation"
            className="scroll-mt-24 space-y-4 border-t border-[var(--line)] pt-5"
          >
            {entries.length ? (
              <>
                <OrderConversation entries={entries} locale={locale} />
                {composer}
              </>
            ) : (
              <details>
                <summary className="text-link cursor-pointer">
                  {sk ? "Napísať do predajne" : "Message the shop"}
                </summary>
                <div className="mt-4">{composer}</div>
              </details>
            )}
          </section>
        ) : null}
        <MadeForYou className="max-w-[40rem]" />
        <p className="flex flex-wrap items-center gap-x-3 border-t border-gray-5 pt-5 text-sm text-gray-11">
          <span>{t.help}</span>
          <span className="inline-flex flex-wrap gap-x-4">
            <SupportLinks orderId={reference} />
          </span>
        </p>
      </article>
    </Container>
  );
}

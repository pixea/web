"use client";
import { useSyncExternalStore, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@radix-ui/themes";
import type { Bag } from "@/shop/bag";
import type { Rates } from "@/shop/delivery";
import { methods, totals, checkoutSchema } from "@/shop/model";
import type { Locales } from "@/i18n/locales";
import { labels } from "@/shop/labels";
import { money } from "@/shop/pricing";
import { submit } from "./actions";
import { LineSummary } from "@/shop/summary";

export type CheckoutProps = {
  bag: Bag;
  path: string;

  locale: Locales;
  signedIn: boolean;
  saved: Record<string, string | undefined>;
  transfer: boolean;
  rates: Rates;
  percent: number;
};
const inputs = {
  name: "name",
  email: "email",
  phone: "tel",
  street: "address-line1",
  additional: "address-line2",
  city: "address-level2",
  zip: "postal-code",
  country: "country-name",
} as const;
const subscribe = () => () => {};
export default function Checkout(props: CheckoutProps) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!hydrated)
    return (
      <div className="shop" aria-busy>
        {labels[props.locale].checkout}…
      </div>
    );
  return <CheckoutForm {...props} />;
}
function CheckoutForm({
  bag,
  path,
  locale,
  saved,
  rates,
  transfer,
  signedIn,
  percent,
}: CheckoutProps) {
  const router = useRouter();
  // Only restore an explicitly saved guest draft when one of its lines is still here.
  const [{ draftKey, draft }] = useState(() => {
    const key = "checkout-" + bag[0].id;
    try {
      const draftKey =
        bag
          .map((l) => "checkout-" + l.id)
          .find((k) => sessionStorage.getItem(k)) ?? key;
      return {
        draftKey,
        draft: JSON.parse(sessionStorage.getItem(draftKey) ?? "{}"),
      };
    } catch {
      return { draftKey: key, draft: {} };
    }
  });
  const t = labels[locale];
  const choices = methods.filter(
    (m) => rates[m] && (transfer || rates[m]?.cod != null),
  );
  const [delivery, setDelivery] = useState<(typeof methods)[number]>(
    choices.includes(draft.delivery)
      ? draft.delivery
      : saved.street && choices.includes("courier")
        ? "courier"
        : choices[0],
  );
  const [payment, setPayment] = useState(
    transfer && !(draft.payment === "cod" && rates[delivery]?.cod != null)
      ? "transfer"
      : "cod",
  );
  const [data, setData] = useState<Record<string, string | undefined>>({
    ...saved,
    country: saved.country || "SK",
    ...Object.fromEntries(
      Object.entries<string>(draft.data ?? {}).filter(([, v]) => !!v),
    ),
  });
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  const [review, setReview] = useState(!!draft.review && !!draft.data);
  const [editing, setEditing] = useState(!signedIn);
  const hasContact = !!(saved.email || saved.name || saved.phone);
  const hasAddress = !!(
    saved.street &&
    saved.city &&
    saved.zip &&
    saved.country
  );

  const rate = rates[delivery];
  const currency = (n: number) => money(n, locale);
  const usePercent =
    data.email?.toLowerCase() === saved.email?.toLowerCase() ? percent : 0;
  const { discount, total, subtotal } = totals(
    bag.map((r) => r.quote!),
    rate?.shipping ?? 0,
    payment === "cod" ? (rate?.cod ?? 0) : 0,
    usePercent,
  );
  if (!rate)
    return (
      <div className="shop">
        <p role="alert">{t.noDelivery}</p>
        <a href={path}>{t.back}</a>
      </div>
    );
  const courier = delivery === "courier";
  const details = {
    name: data.name,
    email: data.email,
    phone: data.phone,
    delivery,
    payment,
    ...(courier
      ? {
          address: {
            street: data.street,
            additional: data.additional || "",
            city: data.city,
            zip: data.zip,
            country: data.country,
          },
        }
      : { destination: data.destination }),
  };
  function field(key: keyof typeof inputs) {
    return (
      <label key={key}>
        {key === "email" ? "E-mail" : key === "street" ? t.address : t[key]}
        <input
          type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
          required={key !== "additional"}
          autoComplete={inputs[key]}
          name={key}
          value={data[key] ?? ""}
          onChange={(e) => setData({ ...data, [key]: e.target.value })}
        />
      </label>
    );
  }
  return (
    <form
      className="shop max-w-5xl"
      onSubmit={(e) => {
        e.preventDefault();
        setError(false);
        if (!checkoutSchema.safeParse(details).success) {
          setEditing(true);
          setReview(false);
          setError(true);
          return;
        }
        if (!review) {
          setReview(true);
          window.scrollTo(0, 0);
          return;
        }
        start(async () => {
          try {
            const result = await submit(
              details,
              bag.map(({ id, revision, quote }) => ({
                id,
                revision,
                quote: quote && { price: quote.price },
              })),
              total,
            );
            if (result) {
              try {
                sessionStorage.removeItem(draftKey);
              } catch {}
              router.replace("/" + locale + "/receipt/" + result.id);
              return;
            }
          } catch {}
          setError(true);
        });
      }}
    >
      <div className="shop-row">
        <h1>{review ? t.review : t.checkout}</h1>
        {!signedIn && (
          <a
            href={
              "/" +
              locale +
              "/auth?redirect=" +
              encodeURIComponent(path + "?step=checkout")
            }
            onClick={() =>
              sessionStorage.setItem(
                draftKey,
                JSON.stringify({ data, delivery, payment, review }),
              )
            }
          >
            {t.save}
          </a>
        )}
      </div>
      <div className="grid gap-6 md:grid-cols-[1.4fr_1fr] items-start">
        <section className="shop-panel">
          {review ? (
            <>
              <p>
                {data.name}
                <br />
                {data.email} · {data.phone}
              </p>
              <p>
                {t[delivery]} ·{" "}
                {courier
                  ? [
                      data.street,
                      data.additional,
                      data.city,
                      data.zip,
                      data.country,
                    ]
                      .filter(Boolean)
                      .join(", ")
                  : data.destination}
              </p>
              <p>{payment === "cod" ? t.cod : t.transfer}</p>
              <Button
                type="button"
                variant="soft"
                onClick={() => {
                  setReview(false);
                  setEditing(true);
                }}
              >
                {t.edit}
              </Button>
            </>
          ) : (
            <>
              {!editing && hasContact && (
                <div className="shop-row">
                  <p>
                    {data.name}
                    <br />
                    {data.email} · {data.phone}
                  </p>
                  <button
                    className="shop-link"
                    type="button"
                    onClick={() => setEditing(true)}
                  >
                    {t.edit}
                  </button>
                </div>
              )}
              <div className="shop-fields">
                {(editing || !saved.name) && field("name")}
                {(editing || !saved.email) && field("email")}
                {(editing || !saved.phone) && field("phone")}
              </div>
              <h2>{t.delivery}</h2>
              {choices.map((method) => (
                <label className="shop-radio" key={method}>
                  <input
                    type="radio"
                    name="delivery"
                    checked={method === delivery}
                    onChange={() => {
                      setDelivery(method);
                      if (rates[method]?.cod === null) setPayment("transfer");
                    }}
                  />
                  {t[method]}{" "}
                  <span className="ml-auto">
                    {currency(rates[method]!.shipping)}
                  </span>
                </label>
              ))}
              {courier && !editing && hasAddress ? (
                <div className="shop-row">
                  <p>
                    {[
                      data.street,
                      data.additional,
                      data.city,
                      data.zip,
                      data.country,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                  <button
                    type="button"
                    className="shop-link"
                    onClick={() => setEditing(true)}
                  >
                    {t.edit}
                  </button>
                </div>
              ) : courier ? (
                <div className="shop-fields">
                  {field("street")}
                  {field("additional")}
                  {field("city")}
                  {field("zip")}
                  {field("country")}
                </div>
              ) : (
                <label>
                  {t.destination}
                  <input
                    required
                    value={data.destination ?? ""}
                    onChange={(e) =>
                      setData({ ...data, destination: e.target.value })
                    }
                  />
                </label>
              )}
              <h2>{t.payment}</h2>
              {transfer && (
                <label className="shop-radio">
                  <input
                    type="radio"
                    name="payment"
                    checked={payment === "transfer"}
                    onChange={() => setPayment("transfer")}
                  />
                  {t.transfer}
                </label>
              )}
              {rate.cod !== null && (
                <label className="shop-radio">
                  <input
                    type="radio"
                    name="payment"
                    checked={payment === "cod"}
                    onChange={() => setPayment("cod")}
                  />
                  {t.cod}
                  <span className="ml-auto">{currency(rate.cod)}</span>
                </label>
              )}
            </>
          )}
        </section>
        <aside className="shop-panel min-w-0">
          <a href={path}>{t.back}</a>
          {bag.map((row) => (
            <LineSummary
              key={row.id}
              line={row.quote!}
              locale={locale}
              source={"line=" + row.id}
            />
          ))}
          <div className="shop-row">
            {t.subtotal}
            <b>{currency(subtotal)}</b>
          </div>
          {discount > 0 && (
            <div className="shop-row">
              {t.discount} · {usePercent}%<b>−{currency(discount)}</b>
            </div>
          )}
          <div className="shop-row">
            {t[delivery]}
            <b>{currency(rate.shipping)}</b>
          </div>
          {payment === "cod" && (
            <div className="shop-row">
              {t.cod}
              <b>{currency(rate.cod ?? 0)}</b>
            </div>
          )}
        </aside>
      </div>
      {error && <p role="alert">{review ? t.error : t.notReady}</p>}
      <div className="shop-row shop-total">
        <strong>
          {t.amount} · {currency(total)}
        </strong>
        <Button size="3" loading={pending} type="submit">
          {review ? t.confirm : t.review}
        </Button>
      </div>
    </form>
  );
}

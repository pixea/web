"use client";

import { useState, useTransition, type ReactNode, type FormEvent } from "react";
import { Button, TextField } from "@radix-ui/themes";
import { useRouter } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { copy, money } from "@/shop/copy";
import RewardLine from "@/components/reward-line";
import type { Address, Details, Shipping, Saving } from "@/shop/model";
import { placeOrder } from "./actions";

type Props = {
  config: Shipping;
  locale: Locales;
  subtotal: number;
  reward?: Saving;
  itemId: string;
  revision: string;
  bankRevision: string;
  email: string;
  phone: string;
  saved?: Partial<Address>;
  children: ReactNode;
};

export default function CheckoutForm(props: Props) {
  return <Fields {...props} key={props.revision + props.bankRevision} />;
}

function Fields({
  locale,
  config,
  subtotal,
  reward,
  itemId,
  revision,
  bankRevision,
  email,
  phone,
  saved,
  children,
}: Props) {
  const router = useRouter();
  const t = copy[locale];
  const storageKey = "pixea.checkout." + itemId;
  const [values, setValues] = useState<Details>({
    email,
    phone,
    delivery: config.zbox ? "zbox" : "courier",
    payment: config.transfer ? "transfer" : "collection",
    point: "",
    address: {
      street: saved?.street ?? "",
      additional: saved?.additional ?? "",
      city: saved?.city ?? "",
      zip: saved?.zip ?? "",
    },
  });
  const [ready, setReady] = useState(false);
  const [review, setReview] = useState(false);
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState<
    "changed" | "invalid" | "missing" | "retry"
  >();
  const [pending, start] = useTransition();
  const rate = config[values.delivery]!;
  const paymentFee =
    values.payment === "collection" ? (rate.collection ?? 0) : 0;
  const total = subtotal + rate.fee + paymentFee;
  const address = values.address;
  const courier = values.delivery === "courier";
  const point = config.points.find((p) => p.id === values.point);
  const currency = (n: number) => money(n, locale);

  const [restore] = useState(() => (element: HTMLFormElement | null) => {
    if (!element) return;
    setReady(true);
    try {
      const draft = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
      if (!draft || (draft.owner && draft.owner !== email)) return;
      setChanged(
        draft.revision !== revision || draft.bankRevision !== bankRevision,
      );
      const data: Details = draft.values;
      if (!data?.address || !config[data.delivery]) return;
      if (
        data.payment === "collection" &&
        config[data.delivery]?.collection === undefined
      )
        data.payment = "transfer";
      if (!config.transfer) data.payment = "collection";
      if (!config.points.some((p) => p.id === data.point)) data.point = "";
      setValues({
        ...data,
        email: email || data.email,
        phone: data.phone || phone,
      });
    } catch {
      return;
    }
  });
  function update(patch: Partial<Details>) {
    const next = { ...values, ...patch };
    setValues(next);
    setError(undefined);
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ owner: email, values: next, revision, bankRevision }),
      );
    } catch {
      return;
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!review) {
      setChanged(false);
      setReview(true);
      return;
    }
    setError(undefined);
    start(async () => {
      try {
        const result = await placeOrder(values, revision, bankRevision);
        if ("id" in result && result.id) {
          try {
            sessionStorage.removeItem(storageKey);
          } catch {}
          router.replace({
            pathname: "/receipt/[id]",
            params: { id: result.id },
          });
          return;
        }
        const reason = result.error ?? "retry";
        setError(reason);
        if (reason === "invalid") setReview(false);
        if (reason === "changed") router.refresh();
      } catch {
        setError("retry");
      }
    });
  }
  function field(key: keyof Address | "email" | "phone", autoComplete: string) {
    const contact = key === "email" || key === "phone";
    const value = contact ? values[key] : address[key];
    return (
      <label className="grid gap-1 text-sm font-medium">
        {t[key]}
        <TextField.Root
          size="3"
          name={key}
          type={key === "phone" ? "tel" : key === "email" ? "email" : "text"}
          required={key !== "additional"}
          autoComplete={autoComplete}
          value={value}
          readOnly={key === "email" && !!email}
          maxLength={key === "email" ? 254 : key === "additional" ? 100 : 160}
          list={key === "street" ? "streets" : undefined}
          pattern={key === "zip" ? "[0-9]{3} ?[0-9]{2}" : undefined}
          onChange={(event) => {
            const next = event.target.value;
            const match =
              key === "street" &&
              config.suggestions.find((s) => s.street === next);
            if (contact) update({ [key]: next });
            else
              update({
                address: {
                  ...address,
                  ...(match ? { zip: match.zip, city: match.city } : {}),
                  [key]: next,
                },
              });
          }}
        />
      </label>
    );
  }
  return (
    <form
      ref={restore}
      onSubmit={submit}
      className="grid gap-6 mb-12 md:grid-cols-[minmax(0,1.3fr)_minmax(16rem,1fr)] md:gap-12"
    >
      <fieldset disabled={!ready || pending} className="min-w-0 space-y-4">
        <h2 className="text-xl font-semibold">{t.delivery}</h2>
        {review ? (
          <div className="space-y-2 break-words">
            <p>
              {values.email}
              <br />
              {values.phone}
            </p>
            <p>
              {t[values.delivery]}
              <br />
              {courier
                ? [
                    address.street,
                    address.additional,
                    address.zip + " " + address.city,
                  ]
                    .filter(Boolean)
                    .join(", ")
                : point?.label}
            </p>
            <p>{t[values.payment]}</p>
            <Button
              type="button"
              disabled={pending}
              variant="soft"
              onClick={() => {
                setReview(false);
                setError(undefined);
              }}
            >
              {t.edit}
            </Button>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {field("email", "email")}
              {field("phone", "tel")}
            </div>
            <div className="grid gap-1">
              {(["zbox", "courier"] as const).map(
                (method) =>
                  config[method] && (
                    <label
                      key={method}
                      className="flex items-center gap-2 min-h-11"
                    >
                      <input
                        type="radio"
                        name="delivery"
                        checked={method === values.delivery}
                        value={method}
                        onChange={() =>
                          update({
                            delivery: method,
                            point: "",
                            payment:
                              config[method]?.collection === undefined
                                ? "transfer"
                                : values.payment,
                          })
                        }
                      />
                      {t[method]}
                      <span className="ml-auto">
                        {currency(config[method].fee)}
                      </span>
                    </label>
                  ),
              )}
            </div>
            {courier ? (
              <div className="grid gap-3">
                {field("street", "address-line1")}
                <datalist id="streets">
                  {config.suggestions.map((s) => (
                    <option key={s.street + s.zip} value={s.street}>
                      {s.city}
                    </option>
                  ))}
                </datalist>
                {field("additional", "address-line2")}
                <div className="grid grid-cols-[7rem_1fr] gap-3">
                  {field("zip", "postal-code")}
                  {field("city", "address-level2")}
                </div>
              </div>
            ) : (
              <label className="grid gap-1 text-sm font-medium">
                {t.point}
                <select
                  className="min-w-0 w-full rounded-md border border-gray-7 px-2 py-3 bg-panel-solid text-base"
                  name="point"
                  required
                  value={values.point}
                  onChange={(e) => update({ point: e.target.value })}
                >
                  <option value="">—</option>
                  {config.points.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <fieldset>
              <legend className="text-xl font-semibold mb-2">
                {t.payment}
              </legend>
              {config.transfer && (
                <label className="flex gap-2 items-center min-h-11">
                  <input
                    name="payment"
                    type="radio"
                    value="transfer"
                    checked={values.payment === "transfer"}
                    onChange={() => update({ payment: "transfer" })}
                  />
                  {t.transfer}
                </label>
              )}
              {rate.collection !== undefined && (
                <label className="flex gap-2 items-center min-h-11">
                  <input
                    name="payment"
                    type="radio"
                    value="collection"
                    checked={values.payment === "collection"}
                    onChange={() => update({ payment: "collection" })}
                  />
                  {t.collection}
                  <span className="ml-auto">{currency(rate.collection)}</span>
                </label>
              )}
            </fieldset>
          </>
        )}
      </fieldset>
      <div className="grid gap-3 content-start tabular-nums">
        <p className="flex justify-between">
          {t.products}
          <span>{currency(subtotal + (reward?.cents ?? 0))}</span>
        </p>
        {reward && <RewardLine reward={reward} locale={locale} />}
        <p className="flex justify-between">
          {t[values.delivery]}
          <span>{currency(rate.fee)}</span>
        </p>
        {values.payment === "collection" && (
          <p className="flex justify-between">
            {t.collection}
            <span>{currency(paymentFee)}</span>
          </p>
        )}
        <p className="flex justify-between gap-2 text-lg font-bold border-t border-gray-6 pt-3">
          {values.payment === "collection" ? t.due : t.total}
          <span>{currency(total)}</span>
        </p>
        {review && (
          <>
            <p>{t.next}</p>
            <div className="flex gap-4 text-sm underline">{children}</div>
          </>
        )}
        {changed && !error && <p role="status">{t.changed}</p>}
        {error && (
          <p role="alert" className="text-red-11">
            {t[error]}
          </p>
        )}
        <Button
          type="submit"
          size="3"
          disabled={
            !ready || pending || error === "changed" || error === "missing"
          }
          loading={pending}
        >
          {review ? t.place : t.confirm}
        </Button>
      </div>
    </form>
  );
}

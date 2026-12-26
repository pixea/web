"use client";

import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
  type FormEvent,
} from "react";
import { ArrowRightIcon, PencilSquareIcon } from "@heroicons/react/24/outline";
import { Button, TextField } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { copy, money } from "@/shop/copy";
import RewardLine from "@/components/reward-line";
import type { Address, Details, Shipping, Saving } from "@/shop/model";
import { placeOrder } from "./actions";

const storageKey = "pixea.checkout";
const limits = {
  email: 254,
  phone: 32,
  additional: 100,
  street: 160,
  zip: 6,
  city: 160,
};

type Props = {
  config: Shipping;
  locale: Locales;
  subtotal: number;
  reward?: Saving;
  cartKey: string;
  firstItem: string;
  revision: string;
  bankRevision: string;
  email: string;
  phone: string;
  saved?: Partial<Address>;
  items: ReactNode;
  children: ReactNode;
};

export default function CheckoutForm(props: Props) {
  return (
    <Fields
      {...props}
      key={props.cartKey + props.revision + props.bankRevision}
    />
  );
}

function Fields({
  locale,
  config,
  subtotal,
  reward,
  cartKey,
  firstItem,
  revision,
  bankRevision,
  email,
  phone,
  saved,
  items,
  children,
}: Props) {
  const router = useRouter();
  const order = useTranslations("Order");
  const [phoneError, setPhoneError] = useState(false);
  const t = copy[locale];
  const labels = useTranslations("Checkout");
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
  const details = useRef<HTMLFieldSetElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    details.current?.querySelector("legend")?.focus({ preventScroll: true });
    details.current?.scrollIntoView({ block: "nearest" });
  }, [review]);
  const rate = config[values.delivery]!;
  const paymentFee =
    values.payment === "collection" ? (rate.collection ?? 0) : 0;
  const total = subtotal + rate.fee + paymentFee;
  const address = values.address;
  const courier = values.delivery === "courier";
  const point = config.points.find((p) => p.id === values.point);
  const currency = (n: number) => money(n, locale);

  function persist(next: Details) {
    sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        owner: email,
        cartKey,
        firstItem,
        values: next,
        revision,
        bankRevision,
      }),
    );
  }

  const [restore] = useState(() => (element: HTMLFormElement | null) => {
    if (!element) return;
    setReady(true);
    try {
      const draft = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
      if (!draft) return;
      const claimed =
        draft.owner === "" && !!email && draft.firstItem === firstItem;
      if (!claimed && (draft.cartKey !== cartKey || draft.owner !== email))
        return;
      setChanged(
        draft.revision !== revision || draft.bankRevision !== bankRevision,
      );
      const data: Details = draft.values;
      if (!data?.address) return;
      const delivery =
        (data.delivery === "zbox" || data.delivery === "courier") &&
        config[data.delivery]
          ? data.delivery
          : values.delivery;
      const collection = config[delivery]?.collection !== undefined;
      const restored: Details = {
        ...data,
        delivery,
        payment:
          collection && (data.payment === "collection" || !config.transfer)
            ? "collection"
            : "transfer",
        point:
          delivery === "zbox" &&
          data.delivery === delivery &&
          config.points.some((p) => p.id === data.point)
            ? data.point
            : "",
        email: email || data.email,
        phone: data.phone || phone,
      };
      setValues(restored);
      if (claimed) persist(restored);
    } catch {
      return;
    }
  });
  function update(patch: Partial<Details>) {
    const next = { ...values, ...patch };
    setValues(next);
    setError(undefined);
    try {
      persist(next);
    } catch {
      return;
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!review) {
      setChanged(false);
      moveFocus.current = true;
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
        if (reason === "invalid") {
          moveFocus.current = true;
          setReview(false);
        }
        if (reason === "changed") router.refresh();
      } catch {
        setError("retry");
      }
    });
  }
  function field(key: keyof Address | "email" | "phone", autoComplete: string) {
    const contact = key === "email" || key === "phone";
    const value = contact ? values[key] : address[key];
    const invalid = key === "phone" && phoneError;
    return (
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">
        {t[key]}
        <TextField.Root
          size="3"
          name={key}
          type={key === "phone" ? "tel" : key === "email" ? "email" : "text"}
          required={key !== "additional"}
          inputMode={key === "zip" ? "numeric" : undefined}
          variant={key === "email" && email ? "soft" : "surface"}
          color={key === "email" && email ? "gray" : undefined}
          autoComplete={autoComplete}
          value={value}
          readOnly={key === "email" && !!email}
          maxLength={limits[key]}
          list={key === "street" ? "streets" : undefined}
          pattern={
            key === "zip"
              ? "[0-9]{3} ?[0-9]{2}"
              : key === "phone"
                ? String.raw`\+?(?:[ \(\)\-]*[0-9]){7,15}[ \(\)\-]*`
                : undefined
          }
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? "phone-error" : undefined}
          onInvalid={() => {
            if (key === "phone") setPhoneError(true);
          }}
          onChange={(event) => {
            if (key === "phone") setPhoneError(false);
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
        {invalid && (
          <span id="phone-error" role="alert" className="text-red-11">
            {order("invalidPhone")}
          </span>
        )}
      </label>
    );
  }

  function choice(
    name: "payment" | "delivery",
    method: Details["payment"] | Details["delivery"],
    fee: number,
    onChange: () => void,
  ) {
    return (
      <label
        key={method}
        className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-3 hover:bg-gray-2 has-[:checked]:bg-blue-2"
      >
        <input
          type="radio"
          className="size-4 shrink-0 cursor-pointer accent-blue-9"
          name={name}
          value={method}
          checked={values[name] === method}
          onChange={onChange}
        />
        {t[method]}
        <span className="ml-auto whitespace-nowrap font-medium tabular-nums">
          {currency(fee)}
        </span>
      </label>
    );
  }
  const options =
    "divide-y divide-gray-5 overflow-hidden rounded-xl border border-gray-6";
  const heading = "mb-4 text-xl font-semibold tracking-tight";
  return (
    <form
      ref={restore}
      onSubmit={submit}
      className="grid min-w-0 items-start gap-7 md:grid-cols-[minmax(0,1.55fr)_minmax(19rem,1fr)] md:gap-10 lg:gap-16"
    >
      <div className="grid min-w-0 gap-7">
        {items}
        <fieldset
          ref={details}
          disabled={!ready || pending}
          className="min-w-0 scroll-mt-24"
        >
          <legend tabIndex={-1} className={heading}>
            {review ? labels("address") : labels("contact")}
          </legend>
          {review ? (
            <div className="grid justify-items-start gap-4 [overflow-wrap:anywhere]">
              <div>
                <p>{values.email}</p>
                <p>{values.phone}</p>
              </div>
              <div>
                <p className="font-medium">{t[values.delivery]}</p>
                <p className="text-gray-11">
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
              </div>
              <p>{t[values.payment]}</p>
              <Button
                type="button"
                variant="soft"
                className="min-h-10"
                onClick={() => {
                  moveFocus.current = true;
                  setReview(false);
                  setError(undefined);
                }}
              >
                <PencilSquareIcon className="size-4" />
                {t.edit}
              </Button>
            </div>
          ) : (
            <div className="grid gap-7">
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
                {field("email", "email")}
                {field("phone", "tel")}
              </div>
              <fieldset className="min-w-0">
                <legend className={heading}>{t.delivery}</legend>
                <div className={options}>
                  {(["zbox", "courier"] as const).map((method) => {
                    const shipping = config[method];
                    return (
                      shipping &&
                      choice("delivery", method, shipping.fee, () =>
                        update({
                          delivery: method,
                          point: "",
                          payment:
                            shipping.collection === undefined
                              ? "transfer"
                              : values.payment,
                        }),
                      )
                    );
                  })}
                </div>
                {courier ? (
                  <div className="mt-4 grid gap-4">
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
                  <label className="mt-4 grid gap-1.5 text-sm font-medium">
                    {t.point}
                    <select
                      className="h-11 min-w-0 w-full rounded-lg border border-gray-7 px-2 bg-panel-solid text-base font-normal"
                      name="point"
                      required
                      value={values.point}
                      onChange={(e) => update({ point: e.target.value })}
                    >
                      <option value="">{labels("point")}</option>
                      {config.points.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </fieldset>
              <fieldset className="min-w-0">
                <legend className={heading}>{t.payment}</legend>
                <div className={options}>
                  {config.transfer &&
                    choice("payment", "transfer", 0, () =>
                      update({ payment: "transfer" }),
                    )}
                  {rate.collection !== undefined &&
                    choice("payment", "collection", rate.collection, () =>
                      update({ payment: "collection" }),
                    )}
                </div>
              </fieldset>
            </div>
          )}
        </fieldset>
      </div>
      <section className="grid min-w-0 gap-3 rounded-2xl bg-gray-2 p-5 tabular-nums sm:p-6 md:sticky md:top-24">
        <h2 className="mb-1 text-xl font-semibold tracking-tight">
          {labels("summary")}
        </h2>
        <p className="flex justify-between gap-2">
          {t.products}
          <span>{currency(subtotal + (reward?.cents ?? 0))}</span>
        </p>
        {reward && <RewardLine reward={reward} locale={locale} />}
        <p className="flex justify-between gap-2">
          {t[values.delivery]}
          <span>{currency(rate.fee)}</span>
        </p>
        {values.payment === "collection" && (
          <p className="flex justify-between gap-2">
            {t.collection}
            <span>{currency(paymentFee)}</span>
          </p>
        )}
        <p
          className="mt-1 flex justify-between gap-2 border-t border-gray-6 pt-4 text-lg font-semibold"
          aria-live="polite"
          aria-atomic="true"
        >
          {values.payment === "collection" ? t.due : t.total}
          <span className="whitespace-nowrap">{currency(total)}</span>
        </p>
        {review && (
          <div className="grid gap-2 text-sm text-gray-11">
            <p>{t.next}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-2 underline underline-offset-2 empty:hidden">
              {children}
            </div>
          </div>
        )}
        {changed && !error && <p role="status">{t.changed}</p>}
        {error && (
          <p role="alert" className="text-red-11">
            {t[error]}
          </p>
        )}
        <Button
          type="submit"
          className="mt-2 min-h-11 h-auto whitespace-normal py-2"
          size="3"
          disabled={
            !ready || pending || error === "changed" || error === "missing"
          }
          loading={pending}
        >
          {review ? (
            t.place
          ) : (
            <>
              {t.confirm}
              <ArrowRightIcon className="size-4 shrink-0" />
            </>
          )}
        </Button>
      </section>
    </form>
  );
}

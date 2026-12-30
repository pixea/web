"use client";

import { FieldLabel } from "@/components/field-label";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useTransition,
  type ReactNode,
  type FormEvent,
} from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import type { Locales } from "@/i18n/locales";
import { copy, money } from "@/shop/copy";
import RewardLine from "@/components/reward-line";
import { GuaranteeNotice } from "@/components/shop/guarantee";
import { EMAIL, PHONE, POSTCODE, whole } from "@/shop/contact";
import type { Address, Details, Shipping, Saving } from "@/shop/model";
import BillingFields, {
  BillingSummary,
  buyerFor,
  type Draft,
} from "@/components/invoices/billing";
import { Field } from "./field";
import { OrderSummary, SummaryRow } from "./order-summary";
import PickupPoint from "./pickup-point";
import { StepBar, Steps, type Target } from "./steps";

const limits = {
  email: 254,
  phone: 32,
  additional: 100,
  street: 160,
  zip: 6,
  city: 160,
};

const patterns = {
  email: EMAIL,
  phone: PHONE,
  zip: POSTCODE,
  street: ".*\\S.*",
  city: ".*\\S.*",
  additional: undefined,
};

function summarizedFields({
  email,
  phone,
  address,
}: Details): Partial<Record<keyof Address | "phone", boolean>> {
  if (!email) return {};
  const valid = (key: keyof Address | "phone") => {
    const value = key === "phone" ? phone : address[key];
    const pattern = patterns[key];
    return (
      typeof value === "string" &&
      value.length <= limits[key] &&
      (!pattern || whole(pattern).test(value))
    );
  };
  const street = valid("street");
  return {
    phone: valid("phone"),
    street,
    additional: street && valid("additional"),
    zip: valid("zip"),
    city: valid("city"),
  };
}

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
  reminder?: boolean;
  phone: string;
  saved?: Partial<Address>;
  items: ReactNode;
  /** The exact terms and privacy texts the customer agrees to. */
  terms: string;
  liveCart?: ReactNode;
  /** Where the files and the print settings can be changed. */
  steps: [files: Target, print: Target];
  /** The title and anything above the items. */
  /** Leads to the other products. */
  addItem?: ReactNode;
  place?: (
    values: Details,
    revision: string,
    bankRevision: string,
    terms: string,
  ) => Promise<{
    id?: string;
    error?: "changed" | "invalid" | "missing" | "retry" | "recipient";
  }>;
  recover?: (
    revision: string,
  ) => Promise<{ id: string } | { error: "changed" | "retry" }>;
  /** The design preview keeps its own draft and shows its own ending. */
  storageKey?: string;
  onPlaced?: () => void;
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
  reminder,
  email,
  phone,
  saved,
  items,
  terms,
  liveCart,
  steps,
  addItem,
  place,
  recover,
  storageKey = "pixea.checkout",
  onPlaced,
}: Props) {
  const router = useRouter();
  const order = useTranslations("Order");
  const [wrong, setWrong] = useState<string[]>([]);
  const [agreed, setAgreed] = useState(false);
  const t = copy[locale];
  const labels = useTranslations("Checkout");
  const [values, setValues] = useState<Draft>({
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
  const [compact, setCompact] = useState(() => summarizedFields(values));
  const [review, setReview] = useState(false);
  const [pointRemoved, setPointRemoved] = useState(false);
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState<
    "changed" | "invalid" | "missing" | "retry" | "offline"
  >();
  const recovering = error === "offline" || error === "retry";
  const [checking, setChecking] = useState(false);
  const [pending, start] = useTransition();
  const details = useRef<HTMLFieldSetElement>(null);
  const top = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef<boolean | "recipient">(false);
  useEffect(() => {
    if (!moveFocus.current || pending) return;
    const target = moveFocus.current;
    moveFocus.current = false;
    if (target === "recipient") {
      details.current
        ?.querySelector<HTMLInputElement>("input[name=email]")
        ?.focus();
      return;
    }
    // Each step starts at its title, at the top of the page.
    top.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [review, pending]);
  // The browser's own Back leads from the check to the delivery details.
  useEffect(() => {
    const back = () =>
      setReview((open) => {
        if (open) moveFocus.current = true;
        return false;
      });
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const mark = (key: string, on: boolean) =>
    setWrong((all) => [
      ...all.filter((entry) => entry !== key),
      ...(on ? [key] : []),
    ]);
  const rate = config[values.delivery]!;
  const paymentFee =
    values.payment === "collection" ? (rate.collection ?? 0) : 0;
  const total = subtotal + rate.fee + paymentFee;
  const address = values.address;
  const streetLine = [
    compact.street && address.street,
    compact.additional && address.additional,
  ]
    .filter(Boolean)
    .join(", ");
  const cityLine = [compact.zip && address.zip, compact.city && address.city]
    .filter(Boolean)
    .join(" ");
  const courier = values.delivery === "courier";
  const billing = config.billing ? buyerFor(values) : undefined;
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
        phone: claimed && !data.phone ? phone : data.phone,
        address:
          claimed && !Object.values(data.address).some(Boolean)
            ? values.address
            : data.address,
      };
      setPointRemoved(
        data.delivery === "zbox" && !!data.point && !restored.point,
      );
      setValues(restored);
      if (email) setCompact(summarizedFields(restored));
      if (claimed) persist(restored);
    } catch {
      return;
    }
  });
  function update(patch: Partial<Draft>) {
    if ("point" in patch) setPointRemoved(false);
    const next = { ...values, ...patch };
    setValues(next);
    setError(undefined);
    try {
      persist(next);
    } catch {
      return;
    }
  }
  function openReceipt(id: string) {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {}
    if (onPlaced) return onPlaced();
    router.replace({ pathname: "/receipt/[id]", params: { id } });
  }
  async function checkReceipt() {
    if (!recover) return setError("retry");
    setChecking(true);
    setError(undefined);
    try {
      const result = await recover(revision);
      if ("id" in result) return openReceipt(result.id);
      setError(result.error);
      if (result.error === "changed") router.refresh();
    } catch {
      setError("offline");
    } finally {
      setChecking(false);
    }
  }
  const reconnect = useEffectEvent(() => {
    if (!pending && error === "offline") start(checkReceipt);
  });
  useEffect(() => {
    const online = () => reconnect();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, []);
  function editDetails() {
    setError(undefined);
    window.history.back();
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (error === "offline") return start(checkReceipt);
    if (!review) {
      setChanged(false);
      moveFocus.current = true;
      setReview(true);
      window.history.pushState(null, "", window.location.href);
      return;
    }
    if (!place) return;
    setError(undefined);
    start(async () => {
      try {
        const result = await place(
          { ...values, billing },
          revision,
          bankRevision,
          terms,
        );
        if (result.id) return openReceipt(result.id);
        const reason = result.error ?? "retry";
        if (reason === "retry") return checkReceipt();
        if (reason === "recipient") {
          mark("recipient", true);
          moveFocus.current = "recipient";
          setReview(false);
          return;
        }
        setError(reason);
        if (reason === "invalid") {
          moveFocus.current = true;
          setReview(false);
        }
        if (reason === "changed") router.refresh();
      } catch {
        return checkReceipt();
      }
    });
  }
  function summary(first: "phone" | "street", lines: ReactNode) {
    const contact = first === "phone";
    return (
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">{lines}</div>
        <button
          type="button"
          className="text-link -mt-2.5 shrink-0"
          aria-label={labels(contact ? "editContact" : "editAddress")}
          onClick={() => {
            setCompact(
              contact ? { ...compact, phone: false } : { phone: compact.phone },
            );
            requestAnimationFrame(() =>
              details.current
                ?.querySelector<HTMLInputElement>(`[name=${first}]`)
                ?.focus(),
            );
          }}
        >
          {labels("edit")}
        </button>
      </div>
    );
  }
  function field(key: keyof Address | "email" | "phone", autoComplete: string) {
    const contact = key === "email" || key === "phone";
    const value = contact ? values[key] : address[key];
    const recipient =
      reminder && key === "email"
        ? locale === "sk"
          ? "Použite e-mail, na ktorý vám prišla pripomienka."
          : "Use the address that received your reminder."
        : undefined;
    return (
      <Field
        label={t[key]}
        hint={recipient}
        error={
          contact && wrong.includes(key)
            ? order(key === "email" ? "invalidEmail" : "invalidPhone")
            : wrong.includes("recipient")
              ? recipient
              : undefined
        }
        name={key}
        type={key === "phone" ? "tel" : key === "email" ? "email" : "text"}
        required={key !== "additional"}
        inputMode={key === "zip" ? "numeric" : undefined}
        autoComplete={autoComplete}
        value={value}
        maxLength={limits[key]}
        list={key === "street" ? "streets" : undefined}
        pattern={patterns[key]}
        onInvalid={(event) => {
          if (!contact) return;
          // Our own message replaces the browser's, so we also move the focus.
          event.preventDefault();
          mark(key, true);
          const input = event.currentTarget;
          if (input.form?.querySelector(":is(input, select):invalid") === input)
            input.focus();
        }}
        onChange={(event) => {
          mark(key, false);
          if (recipient) mark("recipient", false);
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
        className="choice flex min-h-[3.25rem] cursor-pointer items-center gap-3 font-semibold"
      >
        <input
          type="radio"
          className="size-5 shrink-0 cursor-pointer accent-[var(--link)]"
          name={name}
          value={method}
          checked={values[name] === method}
          onChange={onChange}
        />
        {t[method]}
        <span className="ml-auto whitespace-nowrap tabular-nums">
          {currency(fee)}
        </span>
      </label>
    );
  }
  const policy =
    "font-semibold text-[var(--link)] underline underline-offset-2";
  const options = "grid gap-2";
  const heading = "mb-3 text-xl font-bold leading-snug";
  return (
    <form
      ref={restore}
      onSubmit={submit}
      data-review={review || undefined}
      className="grid min-w-0 items-start gap-x-14 gap-y-7 md:grid-cols-[minmax(0,1.6fr)_minmax(19rem,1fr)]"
    >
      <div className="-mb-7 md:col-span-2">
        {!pending && !recovering && liveCart}
        <Steps
          current={review ? 3 : 2}
          links={
            pending || recovering
              ? undefined
              : [...steps, review ? editDetails : undefined]
          }
        />
        <h2 ref={top} tabIndex={-1} className="mb-6 outline-none">
          {labels(review ? "review" : "where")}
        </h2>
        {!place && (
          <p className="mb-5 text-sm text-[var(--muted)]">{labels("sample")}</p>
        )}
      </div>
      <div className="grid min-w-0 gap-8">
        {review && <div className="grid gap-4">{items}</div>}
        <fieldset
          ref={details}
          disabled={!ready || pending}
          className="min-w-0 scroll-mt-24"
        >
          <legend className={heading}>
            {review ? labels("address") : labels("contact")}
          </legend>
          {review ? (
            <div className="grid justify-items-start gap-4 [overflow-wrap:anywhere]">
              <div>
                <p>{values.email}</p>
                <p>{values.phone}</p>
              </div>
              <div>
                <p className="font-semibold">{t[values.delivery]}</p>
                <p className="text-[var(--muted)]">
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
              {billing && (
                <div>
                  <p className="mb-1 font-semibold">
                    {locale === "sk" ? "Fakturačné údaje" : "Billing details"}
                  </p>
                  <BillingSummary buy={billing} locale={locale} />
                </div>
              )}
              <p>{t[values.payment]}</p>
              <button
                type="button"
                className="btn btn-quiet"
                onClick={editDetails}
              >
                {t.edit}
              </button>
            </div>
          ) : (
            <div className="grid gap-7">
              {compact.phone ? (
                summary(
                  "phone",
                  <>
                    <p>{email}</p>
                    <p>{values.phone}</p>
                  </>,
                )
              ) : (
                <div
                  className={
                    email
                      ? "grid gap-3"
                      : "grid gap-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2"
                  }
                >
                  {email ? (
                    <p className="[overflow-wrap:anywhere]">{email}</p>
                  ) : (
                    field("email", "email")
                  )}
                  {field("phone", "tel")}
                </div>
              )}
              <fieldset className="min-w-0">
                <legend className={heading}>
                  <FieldLabel required>{t.delivery}</FieldLabel>
                </legend>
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
                {pointRemoved && (
                  <p
                    role="status"
                    className="mt-3 text-sm text-[var(--danger)]"
                  >
                    {labels("pointRemoved")}
                  </p>
                )}
                {courier ? (
                  <div className="mt-4 grid gap-4">
                    {(streetLine || cityLine) &&
                      summary(
                        "street",
                        <>
                          {streetLine && <p>{streetLine}</p>}
                          {cityLine && <p>{cityLine}</p>}
                        </>,
                      )}
                    {!compact.street && (
                      <>
                        {field("street", "address-line1")}
                        <datalist id="streets">
                          {config.suggestions.map((s) => (
                            <option key={s.street + s.zip} value={s.street}>
                              {s.city}
                            </option>
                          ))}
                        </datalist>
                      </>
                    )}
                    {!compact.additional &&
                      field("additional", "address-line2")}
                    {(!compact.zip || !compact.city) && (
                      <div
                        className={
                          compact.zip || compact.city
                            ? ""
                            : "grid grid-cols-[7rem_1fr] gap-3"
                        }
                      >
                        {!compact.zip && field("zip", "postal-code")}
                        {!compact.city && field("city", "address-level2")}
                      </div>
                    )}
                  </div>
                ) : (
                  <PickupPoint
                    locale={locale}
                    points={config.points}
                    selected={point}
                    onSelect={(point) => update({ point })}
                  />
                )}
              </fieldset>
              {config.billing && (
                <BillingFields
                  locale={locale}
                  values={values}
                  update={update}
                />
              )}
              <fieldset className="min-w-0">
                <legend className={heading}>
                  <FieldLabel required>{t.payment}</FieldLabel>
                </legend>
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
      <OrderSummary
        live
        title={labels("summary")}
        rows={
          <>
            {!review && (
              <div className="order-lines">
                {items}
                {addItem}
              </div>
            )}
            {(review || reward) && (
              <SummaryRow
                label={t.products}
                price={currency(subtotal + (reward?.cents ?? 0))}
              />
            )}
            {reward && <RewardLine reward={reward} locale={locale} />}
            <SummaryRow label={t[values.delivery]} price={currency(rate.fee)} />
            {values.payment === "collection" && (
              <SummaryRow label={t.collection} price={currency(paymentFee)} />
            )}
          </>
        }
        total={[
          values.payment === "collection" ? t.due : t.total,
          currency(total),
        ]}
      >
        {review && (
          <div className="grid gap-3 text-sm">
            <p>{values.payment === "transfer" ? t.pay : t.next}</p>
            <div>
              <p>{labels("custom")}</p>
              <GuaranteeNotice className="text-link" />
            </div>
            <div>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
                <input
                  type="checkbox"
                  name="terms"
                  required
                  checked={agreed}
                  aria-invalid={wrong.includes("terms")}
                  aria-describedby={
                    wrong.includes("terms") ? "terms-note" : undefined
                  }
                  className="mt-0.5 size-5 shrink-0 cursor-pointer accent-[var(--link)]"
                  onInvalid={(event) => {
                    event.preventDefault();
                    mark("terms", true);
                    event.currentTarget.focus();
                  }}
                  onChange={(event) => {
                    mark("terms", false);
                    setAgreed(event.target.checked);
                  }}
                />
                <FieldLabel required>
                  {labels.rich(config.billing ? "agreeInvoice" : "agree", {
                    terms: (text) => (
                      <Link href="/terms" target="_blank" className={policy}>
                        {text}
                      </Link>
                    ),
                    privacy: (text) => (
                      <Link href="/privacy" target="_blank" className={policy}>
                        {text}
                      </Link>
                    ),
                  })}
                </FieldLabel>
              </label>
              {config.billing && (
                <p className="ml-8 text-[var(--muted)]">
                  {labels("printedInvoice")}
                </p>
              )}
              {wrong.includes("terms") && (
                <p
                  id="terms-note"
                  role="alert"
                  className="font-medium text-[var(--danger)]"
                >
                  {labels("agreeFirst")}
                </p>
              )}
            </div>
          </div>
        )}
      </OrderSummary>
      <div className="sticky bottom-0 z-[2] -mx-4 bg-[var(--page)] px-4 md:col-span-2 md:mx-0 md:px-0">
        {changed && !error && <p role="status">{t.changed}</p>}
        {recovering && (
          <p role="status" className="flex gap-2 text-sm text-[var(--muted)]">
            {error === "offline" && (
              <span
                aria-hidden="true"
                className="mt-1.5 size-2 shrink-0 rounded-full bg-[var(--link)] motion-safe:animate-[pulse_1.8s_ease-in-out_2]"
              />
            )}
            {t[error]}
          </p>
        )}
        {error && !recovering && (
          <p role="alert" className="font-medium text-[var(--danger)]">
            {t[error]}
          </p>
        )}
        <StepBar
          className="static mt-2"
          back={
            pending || recovering ? undefined : review ? editDetails : steps[1]
          }
          info={
            !review && (
              <p className="whitespace-nowrap text-2xl font-bold leading-tight tabular-nums max-[359px]:hidden">
                {currency(total)}
              </p>
            )
          }
        >
          <button
            type="submit"
            className="btn btn-main min-w-0 shrink"
            formNoValidate={error === "offline"}
            aria-busy={pending}
            disabled={
              !ready ||
              pending ||
              (review && !place) ||
              error === "changed" ||
              error === "missing"
            }
          >
            <span aria-live="polite">
              {checking
                ? t.checking
                : error === "offline"
                  ? t.checkAgain
                  : review
                    ? t.place
                    : t.confirm}
            </span>
          </button>
        </StepBar>
      </div>
    </form>
  );
}

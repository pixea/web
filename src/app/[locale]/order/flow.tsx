"use client";
import { useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Button } from "@radix-ui/themes";
import type { Locales } from "@/i18n/locales";
import type { Bag, Offer } from "@/shop/bag";
import { Upload } from "@/shop/upload";
import { money } from "@/shop/pricing";
import { labels, quantityLabel } from "@/shop/labels";
import type { Choices } from "@/db/validation";
import { edit } from "./actions";
import Checkout, { type CheckoutProps } from "./checkout";

type Props = Omit<CheckoutProps, "bag" | "path"> & {
  locale: Locales;
  initial: Bag;
  offers: Offer[];
  productId?: string;
  checkout: boolean;
};
export default function OrderFlow({
  locale,
  initial,
  offers,
  productId,
  checkout,
  ...rest
}: Props) {
  const t = labels[locale];
  const router = useRouter();
  const path = locale === "sk" ? "/sk/objednavka" : "/en/order";
  const [state, setState] = useState({ initial, bag: initial });
  if (state.initial !== initial) setState({ initial, bag: initial });
  const { bag } = state;
  const [failure, setFailure] = useState(false);
  const [pending, start] = useTransition();
  const [uploading, busy] = useState(false);
  const product = offers.find((p) => p.id === productId) ?? offers[0];
  const subtotal = bag.reduce((sum, row) => sum + (row.quote?.price ?? 0), 0);
  const ready = !!bag.length && bag.every((row) => row.quote?.ready);
  const update = (row: Bag[number], changes: Partial<Choices> | null) => {
    setFailure(false);
    start(async () => {
      try {
        const updated = await edit(
          row.id,
          row.revision,
          changes ? { ...row.item, ...changes } : null,
        );
        if (updated) {
          setState({ initial, bag: updated });
          return;
        }
      } catch {}
      setFailure(true);
    });
  };
  if (checkout && ready)
    return <Checkout {...rest} bag={bag} path={path} locale={locale} />;
  return (
    <div className="shop max-w-5xl">
      <div className="shop-row">
        <h1>{t.title}</h1>
        {!rest.signedIn && (
          <a
            href={
              "/" +
              locale +
              "/auth?redirect=" +
              encodeURIComponent(
                productId
                  ? path + "?productId=" + encodeURIComponent(productId)
                  : path,
              )
            }
          >
            {t.save}
          </a>
        )}
      </div>
      {!bag.length && <p>{t.intro}</p>}
      {failure && <p role="alert">{t.error}</p>}
      <fieldset disabled={pending || uploading} className="space-y-6 min-w-0">
        {bag.map((row) => {
          const { id, item, quote: q } = row;
          const offer = offers.find((p) => p.id === item.productId);
          const files = item.files;
          const changeCopies = (n: number, index?: number) => {
            if (!Number.isInteger(n) || n < 1 || n > 999) return;
            update(row, {
              files: {
                pieces: index === undefined ? n : files.pieces,
                items: files.items.map((f, i) =>
                  index === undefined || index === i ? { ...f, pieces: n } : f,
                ),
              },
            });
          };
          const optionFields = offer?.configuration.map((c, i) => {
            const value = item.configuration[i]?.value ?? "";
            const set = (v: string) =>
              update(row, {
                configuration: item.configuration.map((a) =>
                  a.id === c.id ? { id: a.id, value: v } : a,
                ),
              });
            return (
              <label key={c.id}>
                {c.name[locale]} {c.required && "*"}
                {c.type === "radio-card" ? (
                  <select value={value} onChange={(e) => set(e.target.value)}>
                    <option value="">—</option>
                    {c.options.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name[locale]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <textarea
                    maxLength={2000}
                    key={value}
                    defaultValue={value}
                    onBlur={(e) => {
                      if (e.target.value !== value) set(e.target.value);
                    }}
                  />
                )}
              </label>
            );
          });
          return (
            <article className="shop-panel" id={id} key={id}>
              <div className="shop-row">
                <h2>{offer?.name[locale] ?? t.unavailable}</h2>
                <button className="shop-link" onClick={() => update(row, null)}>
                  {t.removeBatch}
                </button>
              </div>
              <div className="photo-grid">
                {files.items.map((f, i) => (
                  <div key={f.id}>
                    <Image
                      unoptimized
                      width={200}
                      height={180}
                      src={"/api/photos/" + f.id + "?line=" + id}
                      alt={f.name}
                    />
                    <small className="truncate block">{f.name}</small>
                    {!q?.composite && (
                      <Quantity
                        title={t.copies + " · " + f.name}
                        value={f.pieces}
                        set={(n) => changeCopies(n, i)}
                      />
                    )}
                    <button
                      className="shop-link text-sm"
                      onClick={() =>
                        update(
                          row,
                          files.items.length === 1
                            ? null
                            : {
                                files: {
                                  ...files,
                                  items: files.items.filter(
                                    (x) => x.id !== f.id,
                                  ),
                                },
                              },
                        )
                      }
                    >
                      {t.remove}
                    </button>
                  </div>
                ))}
              </div>
              <div className="shop-row">
                <Upload
                  locale={locale}
                  line={id}
                  product={item.productId}
                  label={t.adding}
                  busy={busy}
                />
                <div className="flex items-center gap-3">
                  {q?.composite ? t.copies : t.apply}
                  <Quantity
                    value={files.pieces}
                    title={q?.composite ? t.copies : t.apply}
                    set={(n) => changeCopies(n)}
                  />
                </div>
              </div>
              <div className="shop-fields">
                <label>
                  {t.product}
                  <select
                    value={item.productId}
                    onChange={(e) => update(row, { productId: e.target.value })}
                  >
                    {!offer && <option value={item.productId}>—</option>}
                    {offers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name[locale]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t.size}
                  <select
                    value={item.size?.dimensions.join("x")}
                    onChange={(e) =>
                      update(row, {
                        size: {
                          dimensions: e.target.value.split("x").map(Number) as [
                            number,
                            number,
                          ],
                        },
                      })
                    }
                  >
                    {offer?.size.options.map((s) => (
                      <option
                        key={s.dimensions.join()}
                        value={s.dimensions.join("x")}
                      >
                        {s.dimensions.join(" × ")} mm
                      </option>
                    ))}
                  </select>
                </label>
                {optionFields?.filter(
                  (_, i) =>
                    offer?.configuration[i].required &&
                    !offer.configuration[i].default,
                )}
              </div>
              {offer?.configuration.some((c) => !c.required || c.default) && (
                <details>
                  <summary>{t.options}</summary>
                  <div className="shop-fields mt-3">
                    {optionFields?.filter(
                      (_, i) =>
                        !offer.configuration[i].required ||
                        offer.configuration[i].default,
                    )}
                  </div>
                </details>
              )}
              {offer?.image && (
                <figure className="flex items-center gap-3">
                  <Image
                    unoptimized
                    src={offer.image}
                    alt=""
                    width={100}
                    height={90}
                    className="rounded-lg"
                  />
                  <figcaption className="text-sm text-gray-11">
                    {t.preview}
                  </figcaption>
                </figure>
              )}
              {q && !q.ready && <p role="alert">{t.notReady}</p>}
              {q && (
                <div className="shop-row border-t border-gray-6 pt-4">
                  <span>
                    {quantityLabel(
                      locale,
                      files.items.length,
                      q.totalPieces,
                      q.composite,
                    )}
                  </span>
                  <strong>{money(q.price, locale)}</strong>
                </div>
              )}
            </article>
          );
        })}
        {product ? (
          <Upload
            locale={locale}
            product={product.id}
            label={bag.length ? t.more : t.upload}
            busy={busy}
          />
        ) : (
          <p>{t.unavailable}</p>
        )}
      </fieldset>
      {!!bag.length && (
        <div className="shop-row shop-total">
          <strong aria-live="polite">
            {t.subtotal} · {money(subtotal, locale)}
          </strong>
          <Button
            size="3"
            disabled={!ready || pending || uploading}
            onClick={() => router.push(path + "?step=checkout")}
          >
            {t.checkout}
          </Button>
        </div>
      )}
    </div>
  );
}

function Quantity({
  value,
  set,
  title,
}: {
  value: number;
  set: (n: number) => void;
  title: string;
}) {
  return (
    <div className="quantity">
      <button
        aria-label={"− " + title}
        disabled={value === 1}
        onClick={() => set(value - 1)}
      >
        −
      </button>
      <input
        key={value}
        aria-label={title}
        type="number"
        min={1}
        max={999}
        defaultValue={value}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const n = e.target.valueAsNumber;
          e.target.value = String(value);
          if (n !== value) set(n);
        }}
      />
      <button
        aria-label={"+ " + title}
        disabled={value === 999}
        onClick={() => set(value + 1)}
      >
        +
      </button>
    </div>
  );
}

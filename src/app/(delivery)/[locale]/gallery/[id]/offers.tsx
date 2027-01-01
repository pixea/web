import { useState } from "react";
import Image from "next/image";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import type { Locales } from "@/i18n/locales";
import { printLimit } from "@/studios/delivery";
import type { printOffer } from "@/studios/offer";

type Offer = ReturnType<typeof printOffer>;

function limitLabel(sk: boolean, min: number, max: number) {
  const count = Number.isFinite(max) ? max : min;
  const range =
    min === max
      ? String(min)
      : !Number.isFinite(max)
        ? (sk ? "aspoň " : "at least ") + min
        : min === 1
          ? (sk ? "najviac " : "up to ") + max
          : min + (sk ? " až " : "–") + max;
  if (!sk) return `Select ${range} ${count === 1 ? "photo" : "photos"}`;
  const unit =
    count === 1 ? "fotografiu" : count < 5 ? "fotografie" : "fotografií";
  return `Vyberte ${range} ${unit}`;
}

export default function Offers({
  products,
  locale,
  showcase,
  only,
  preview,
  pending,
  failed,
  showAll,
  onSelect,
}: {
  products: Offer[];
  locale: Locales;
  showcase: number[];
  only: string | null;
  preview: (index: number) => string;
  pending: boolean;
  failed: boolean;
  showAll: () => void;
  onSelect: (offer: Offer, indexes: string | null) => void;
}) {
  const sk = locale === "sk";
  const [focus, setFocus] = useState(0);
  const featured = showcase[focus] ?? showcase[0];
  return (
    <section
      id="prints"
      className="mt-10 scroll-mt-5 border-t border-gray-6 pt-7 sm:mt-12"
      aria-labelledby="print-title"
    >
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="print-title" className="studio-title !text-2xl sm:!text-3xl">
            {sk ? "Do albumu alebo na stenu?" : "For the album or the wall?"}
          </h2>
          <p className="mt-2 text-sm text-gray-11">
            {sk
              ? "Označte zábery srdiečkom a vyskúšajte si ich v tlači. Rozmer aj orez doladíte pred objednaním."
              : "Heart your favourite shots to try them in print. Fine-tune the size and crop before ordering."}
          </p>
        </div>
        {showcase.length > 1 && (
          <div className="flex items-center gap-2 rounded-full bg-[var(--tint)] text-[var(--link)]">
            <button
              type="button"
              className="grid size-11 place-items-center"
              aria-label={
                sk ? "Predošlý záber na tlač" : "Previous print preview"
              }
              onClick={() =>
                setFocus((focus + showcase.length - 1) % showcase.length)
              }
            >
              <ChevronLeftIcon className="size-5" />
            </button>
            <span className="text-sm tabular-nums" aria-live="polite">
              {focus + 1} / {showcase.length}
            </span>
            <button
              type="button"
              className="grid size-11 place-items-center"
              aria-label={sk ? "Ďalší záber na tlač" : "Next print preview"}
              onClick={() => setFocus((focus + 1) % showcase.length)}
            >
              <ChevronRightIcon className="size-5" />
            </button>
          </div>
        )}
      </div>
      <div
        className={
          products.length > 1
            ? "grid snap-x snap-mandatory auto-cols-[86%] grid-flow-col gap-4 overflow-x-auto pb-2 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-2 sm:overflow-visible " +
              (products.length === 3
                ? "lg:grid-cols-3"
                : products.length >= 4
                  ? "lg:grid-cols-4"
                  : "")
            : "grid sm:max-w-sm"
        }
      >
        {products.map((product) => {
          const paper = product.kind === "prints";
          const magnet = product.kind === "magnet";
          const one = !paper && !magnet && product.min === 1;
          const count = one ? 1 : showcase.length;
          const indexes = one ? String(featured) : only;
          const limit = printLimit(count, product);
          const price =
            product.cents &&
            new Intl.NumberFormat(locale, {
              style: "currency",
              currency: "EUR",
            }).format((product.cents * count) / 100);
          const caption = magnet
            ? sk
              ? "Na chladničku aj pre blízkych"
              : "For the fridge or a little gift"
            : paper
              ? sk
                ? "Na listovanie pri káve"
                : "For slow mornings with the album"
              : product.kind === "canvas"
                ? sk
                  ? "Dominanta obývačky"
                  : "A centrepiece for the living room"
                : sk
                  ? "Na poličku či pracovný stôl"
                  : "For the shelf or your desk";
          return (
            <article
              key={product.id}
              className="flex min-w-0 snap-start flex-col"
            >
              <div
                aria-hidden
                className={"product-scene scene-" + product.kind}
              >
                <div
                  className="product-piece"
                  style={{ aspectRatio: product.ratio }}
                >
                  {(paper || magnet) &&
                    count > 1 &&
                    [1, 2]
                      .slice(0, count - 1)
                      .map((offset) => (
                        <Image
                          key={offset}
                          unoptimized
                          src={preview(
                            showcase[(focus + offset) % showcase.length],
                          )}
                          alt=""
                          width={400}
                          height={300}
                          className="extra-print"
                        />
                      ))}
                  <Image
                    unoptimized
                    src={preview(featured)}
                    alt=""
                    width={540}
                    height={360}
                    className="front-print"
                  />
                </div>
              </div>
              <div className="flex flex-1 flex-col pt-3 pb-2">
                <h3 className="studio-title text-xl">{product.name}</h3>
                <p className="mb-2 mt-1 text-sm text-gray-11">{caption}</p>
                <div className="mt-auto flex flex-wrap items-baseline justify-between gap-1 pb-3 text-sm">
                  <span>
                    {product.dimensions} · {count}{" "}
                    {sk
                      ? "ks"
                      : magnet
                        ? count === 1
                          ? "magnet"
                          : "magnets"
                        : count === 1
                          ? "print"
                          : "prints"}
                  </span>
                  {price && <strong className="text-base">{price}</strong>}
                </div>
                {limit ? (
                  <a href="#photos" onClick={showAll} className="btn btn-quiet">
                    {limitLabel(sk, limit.min, limit.max)}
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled={pending}
                    className="btn btn-main w-full"
                    onClick={() => onSelect(product, indexes)}
                  >
                    {pending
                      ? sk
                        ? "Pripravujem…"
                        : "Preparing…"
                      : magnet
                        ? sk
                          ? "Vytvoriť magnetky"
                          : "Create magnets"
                        : paper
                          ? sk
                            ? only
                              ? "Vytlačiť výber"
                              : "Vytlačiť všetky zábery"
                            : only
                              ? "Print favourites"
                              : "Print all shots"
                          : product.kind === "canvas"
                            ? sk
                              ? "Vytvoriť fotoplátno"
                              : "Create a canvas"
                            : sk
                              ? "Vytvoriť fotopanel"
                              : "Create a photo panel"}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-red-11">
          {sk
            ? "Objednávku sa nepodarilo otvoriť. Obnovte galériu a skúste znova."
            : "Unable to start your order. Refresh the gallery and try again."}
        </p>
      )}
    </section>
  );
}

import Image from "next/image";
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
  percent,
  preview,
  pending,
  showAll,
  onSelect,
}: {
  products: Offer[];
  locale: Locales;
  showcase: number[];
  only: string | null;
  percent?: number;
  preview: (index: number) => string;
  pending: boolean;
  showAll: () => void;
  onSelect: (offer: Offer, indexes: string | null) => void;
}) {
  const sk = locale === "sk";
  const featured = showcase[0];
  return (
    <section
      id="prints"
      className="mt-10 scroll-mt-5 border-t border-gray-6 pt-7 sm:mt-12"
      aria-labelledby="print-title"
    >
      <div className="mb-5">
        <h2 id="print-title" className="studio-title !text-2xl sm:!text-3xl">
          {sk ? "Do albumu alebo na stenu?" : "For the album or the wall?"}
        </h2>
        {percent && (
          <p className="mt-3 inline-flex rounded-full bg-[var(--tint)] px-3 py-1.5 text-sm font-medium text-[var(--link)]">
            {sk
              ? "Zľava od fotografa · " + percent + " % na tlač z tejto galérie"
              : "Photographer discount · " +
                percent +
                "% off prints from this gallery"}
          </p>
        )}
        <p className="mt-2 text-sm text-gray-11">
          {sk
            ? "Vyberte si produkt a rovno dolaďte rozmer a počet kusov."
            : "Pick a product to go straight to size and quantity."}
        </p>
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
          const total = (product.cents ?? 0) * count;
          const price =
            product.cents &&
            new Intl.NumberFormat(locale, {
              style: "currency",
              currency: "EUR",
            }).format(
              (total - Math.round((total * (percent ?? 0)) / 100)) / 100,
            );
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
                          src={preview(showcase[offset])}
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
                            ? "Objednať fotografie"
                            : "Order photo prints"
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
    </section>
  );
}

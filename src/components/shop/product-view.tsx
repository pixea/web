import { useLocale, useTranslations } from "next-intl";
import type { ComponentProps, CSSProperties } from "react";
import { Link } from "@/i18n/navigation";
import { MadeForYou } from "./guarantee";
import { HowItWorks } from "./how-it-works";
import { MaterialShow } from "./material-show";
import { Photo } from "./photo";
import { sizeLabel, type Size } from "./print";
import { materialOf, Print3D } from "./print-3d";
import { ProductTiles, type Tile } from "./product-tiles";
import { SizeTry } from "./size-try";
import { TurnPrint } from "./turn-print";

export type ProductOption = {
  id: string;
  name: string;
  choices: { id: string; name: string; description?: string }[];
};

const butterfly = "/design/butterfly.jpg";
const closeUps = ["photo", "canvas", "panel"];

/** A product's own page. The shop and the design preview both render this. */
export function ProductView({
  name,
  description,
  image,
  price,
  sizes,
  options,
  order,
  onOrder,
  more,
}: {
  name: string;
  description?: string;
  image: string | null;
  price?: string;
  sizes: Size[];
  options: ProductOption[];
  /** Where ordering starts. Leave it out while the product isn't for sale. */
  order?: ComponentProps<typeof Link>["href"];
  onOrder?: () => void;
  more: Tile[];
}) {
  const t = useTranslations("Product");
  const shop = useTranslations("Shop");
  const home = useTranslations("Home");
  const range = useTranslations("Range");
  const locale = useLocale();
  const material = materialOf(image, name);
  const example = material === "magnet" ? "/design/dog.jpg" : butterfly;
  // Magnets use their own 3D finish comparison even with the photo listing image.
  const closeUp =
    material === "magnet" ||
    closeUps.some((file) => image?.endsWith(`/${file}.jpg`));
  const intro = description || (material === "magnet" && range("magnetText"));
  const visibleOptions = options.filter((option) => {
    if (
      !closeUp ||
      (material !== "paper" && material !== "magnet") ||
      !/^(finish|povrch)$/i.test(option.name.trim())
    )
      return true;
    const finishes = option.choices.map(({ name }) =>
      name.trim().toLowerCase(),
    );
    return !(
      finishes.length === 2 &&
      finishes.some((name) => /^(matte|mat|matný|matná)$/.test(name)) &&
      finishes.some((name) => /^(glossy|gloss|lesk|lesklý|lesklá)$/.test(name))
    );
  });
  const custom = !!image && !closeUp;
  const sorted = [...sizes].sort((a, b) => a.short * a.long - b.short * b.long);
  const middle = sorted[Math.floor(sorted.length / 2)];
  // The print has the shape of a size people can really order.
  const ratio = custom
    ? 1
    : Math.min(2.2, middle ? middle.long / middle.short : 1.5);
  const action = order ? (
    <Link
      prefetch={false}
      href={order}
      onClick={onOrder}
      className="btn btn-main"
    >
      {shop("start")}
    </Link>
  ) : (
    <Link href="/contact" className="btn btn-main">
      {shop("contact")}
    </Link>
  );
  const print = (src: string, alt?: string) => (
    <Print3D
      src={src}
      alt={alt}
      material={material}
      sizes="(min-width: 1024px) 640px, 90vw"
      priority={!!alt}
    />
  );
  return (
    <div className="w-full">
      <article className="product-hero">
        <Photo
          aria-hidden
          src={custom ? image : example}
          alt=""
          sizes="64px"
          skeleton={false}
          className="product-glow"
        />
        <div className="product-intro">
          <h1 className="display">{name}</h1>
          {intro && (
            <p className="line-clamp-6 whitespace-pre-line text-pretty text-lg leading-normal">
              {intro}
            </p>
          )}
          <div>
            {order && price && (
              <p className="text-2xl font-bold tabular-nums tracking-tight">
                {price}
              </p>
            )}
            <p className="max-w-[24rem] text-pretty">
              {order ? shop("quote") : shop("notForSale")}
            </p>
          </div>
          {action}
          <div>
            <h2 className="!text-base">{shop("sizes")}</h2>
            <p className="tabular-nums">
              {sorted.map((size) => sizeLabel(size, locale) + " cm").join(", ")}
            </p>
          </div>
          {order && <MadeForYou className="max-w-[26rem]" />}
        </div>
        <TurnPrint>
          <div
            className="turn-print"
            style={{ "--ratio": ratio } as CSSProperties}
          >
            {/* Loose prints come as a small set, one behind another. */}
            {closeUp && material === "paper" && (
              <>
                <div aria-hidden className="turn-behind">
                  {print("/family.jpg")}
                </div>
                <div aria-hidden className="turn-behind turn-last">
                  {print(butterfly)}
                </div>
              </>
            )}
            {print(custom ? image : example, custom ? name : t("example"))}
          </div>
        </TurnPrint>
      </article>

      <div className="product-body">
        <MaterialShow material={closeUp ? material : undefined} image={image} />

        {sorted.length > 0 && (
          <section className="reveal">
            <header className="home-head">
              <h2>{t("sizes")}</h2>
              <p>{t(sorted.length > 1 ? "sizesText" : "sizeText")}</p>
            </header>
            <SizeTry sizes={sorted} material={material} />
          </section>
        )}

        {visibleOptions.length > 0 && (
          <section className="reveal">
            <header className="home-head">
              <h2>{t("options")}</h2>
              <p>{t("optionsText")}</p>
            </header>
            <dl className="product-options">
              {visibleOptions.map((option) => (
                <div key={option.id}>
                  <dt>{option.name}</dt>
                  <dd>
                    <ul>
                      {option.choices.map((choice) => (
                        <li key={choice.id}>
                          <strong>{choice.name}</strong>
                          {choice.description && (
                            <span>{choice.description}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {order && (
          <section className="reveal">
            <header className="home-head">
              <h2>{home("how")}</h2>
            </header>
            <HowItWorks />
          </section>
        )}

        {more.length > 0 && (
          <section className="reveal">
            <header className="home-head">
              <h2>{shop("related")}</h2>
            </header>
            <ProductTiles products={more} />
          </section>
        )}

        {/* Keeps ordering within thumb's reach once the top has scrolled away.
            It has its own room at the end, so it never hides the last lines. */}
        {order && (
          <div className="product-bar">
            <span className="min-w-0">
              <span className="block truncate">{name}</span>
              {price && <strong className="tabular-nums">{price}</strong>}
            </span>
            {action}
          </div>
        )}
      </div>
    </div>
  );
}

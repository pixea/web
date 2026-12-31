import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { GuaranteeNotice } from "./guarantee";
import { HomeHero } from "./home-hero";
import { Photo } from "./photo";
import type { Size } from "./print";
import { HowItWorks } from "./how-it-works";
import { ProductRange } from "./product-range";
import { ProductStories } from "./product-stories";
import type { Tile } from "./product-tiles";
import { Question } from "./question";
import { SizeTry } from "./size-try";
import {
  addressLine,
  contactLinks,
  type ShopDetails,
} from "@/lib/shop-details";

const carriers = [
  ["Packeta", "packeta", 102],
  ["DPD", "dpd", 80],
  ["DPD Pickup", "dpd-pickup", 40],
  ["SPS", "sps", 86],
  ["Balíkovo", "balikovo", 40],
] as const;
const themed = ["dpd", "sps"];
const promises = ["private", "experience", "sharp"] as const;
const questions = ["account", "blurry", "sizes", "returns", "private"] as const;
const exampleSizes: Size[] = [
  { id: "10x15", short: 10, long: 15 },
  { id: "13x18", short: 13, long: 18 },
  { id: "30x45", short: 30, long: 45 },
  { id: "60x90", short: 60, long: 90 },
];

/** At most four sizes, spread from the smallest to the largest. */
function pickSizes(sizes: Size[]) {
  const unique = [
    ...new Map(sizes.map((s) => [s.short + "x" + s.long, s])).values(),
  ].sort((a, b) => a.short * a.long - b.short * b.long);
  if (unique.length <= 4) return unique.length ? unique : exampleSizes;
  return [0, 1, 2, 3].map(
    (n) => unique[Math.round((n * (unique.length - 1)) / 3)],
  );
}

/** The home page. The shop and the design preview both render this. */
export function HomeView({
  products,
  sizes,
  start,
  details,
}: {
  products: Tile[];
  sizes: Size[];
  start: ComponentProps<typeof Link>["href"];
  details: ShopDetails;
}) {
  const t = useTranslations("Home");
  const shop = useTranslations("Shop");
  const locale = useLocale() as Locales;
  const open = products.length > 0;
  const action = (
    <Link
      prefetch={false}
      href={open ? start : "/contact"}
      className="btn btn-main"
    >
      {open ? t("start") : shop("contact")}
    </Link>
  );
  return (
    <div className="flex w-full flex-col gap-16 md:gap-28">
      <HomeHero>
        <h1 className="display">{t("title")}</h1>
        <p className="max-w-[23rem] text-pretty text-lg leading-normal">
          {open ? t("lead") : shop("closed")}
        </p>
        {action}
      </HomeHero>

      {open && (
        <>
          <div id="sizes">
            <ProductRange products={products} sizes={pickSizes(sizes)} />
          </div>

          {/* Links stop at this box. The section inside moves as it appears,
              which would leave its heading under the site header. */}
          <div id="how">
            <section className="reveal">
              <header className="home-head">
                <h2>{t("how")}</h2>
              </header>
              <HowItWorks />
            </section>
          </div>

          <section className="reveal">
            <header className="home-head">
              <h2>{t("products")}</h2>
              <p>{t("productsText")}</p>
            </header>
            <ProductStories products={products} />
          </section>

          <section className="reveal">
            <header className="home-head">
              <h2>{t("try")}</h2>
              <p>{t("tryText")}</p>
            </header>
            <SizeTry sizes={pickSizes(sizes)} />
          </section>
        </>
      )}

      <section className="reveal grid gap-8 md:grid-cols-2 md:gap-16">
        <div>
          <header className="home-head">
            <h2>{t("delivery.title")}</h2>
            <p>{t("delivery.text")}</p>
          </header>
          <ul
            aria-label={t("carriers")}
            className="flex flex-wrap items-center gap-x-8 gap-y-5"
          >
            {carriers.map(([name, file, width]) => (
              <li key={file}>
                {(themed.includes(file) ? ["_light", "_dark"] : [""]).map(
                  (theme) => (
                    <Image
                      key={theme}
                      src={`/other/delivery/${file}${theme}.svg`}
                      width={width}
                      height={40}
                      alt={name}
                      className={
                        theme === "_light"
                          ? "h-8 w-auto dark:hidden"
                          : theme === "_dark"
                            ? "hidden h-8 w-auto dark:block"
                            : "h-8 w-auto"
                      }
                    />
                  ),
                )}
              </li>
            ))}
          </ul>
        </div>
        <address className="panel flex flex-col items-start gap-1 not-italic md:p-8">
          <h3 className="text-lg font-bold">{t("visit.title")}</h3>
          <p className="text-pretty text-[var(--muted)]">{t("visit.text")}</p>
          <p className="mt-3 font-semibold">{addressLine(details.shop)}</p>
          <div className="flex flex-wrap gap-x-5">
            {contactLinks(details, locale).map(({ label, href }) => (
              <a key={href} href={href} className="text-link">
                {label}
              </a>
            ))}
          </div>
        </address>
      </section>

      <section className="reveal">
        <h2 className="sr-only">{t("promises.title")}</h2>
        <ul className="promises">
          {promises.map((id) => (
            <li key={id}>
              <strong>{t(`promises.${id}.big`)}</strong>
              <h3 className="font-bold">{t(`promises.${id}.title`)}</h3>
              <p className="text-pretty text-[var(--muted)]">
                {t(`promises.${id}.text`)}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {open && (
        <>
          <section className="reveal grid gap-x-16 md:grid-cols-[1fr_1.6fr]">
            <header className="home-head">
              <p className="!mb-1.5 !mt-0 !text-[0.9375rem] font-semibold !text-[var(--link)]">
                {t("questions.label")}
              </p>
              <h2>{t("questions.title")}</h2>
            </header>
            <div className="border-t border-[var(--line)]">
              {questions.map((id) => (
                <Question key={id} title={t(`questions.${id}.q`)}>
                  <p>{t(`questions.${id}.a`)}</p>
                  {id === "returns" && (
                    <GuaranteeNotice className="text-link -mt-3 mb-3" />
                  )}
                </Question>
              ))}
            </div>
          </section>

          <section className="closing">
            <Photo
              src="/family.jpg"
              alt=""
              sizes="640px"
              className="closing-photo"
            />
            <div className="flex flex-col items-start gap-4 p-6 sm:p-10 md:p-14">
              <h2 className="closing-title">{t("closing.title")}</h2>
              <p className="max-w-[24rem] text-pretty text-lg">
                {t("closing.text")}
              </p>
              {action}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

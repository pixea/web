import Image from "next/image";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import { Link } from "@/i18n/navigation";
import { brandColors } from "./color-strip";
import { HomeHero } from "./home-hero";
import type { Size } from "./print";
import { ProductTiles, type Tile } from "./product-tiles";
import { stepIds } from "./steps";

const carriers = [
  ["Packeta", "packeta", 102],
  ["DPD", "dpd", 80],
  ["DPD Pickup", "dpd-pickup", 40],
  ["SPS", "sps", 86],
  ["Balíkovo", "balikovo", 40],
] as const;
const themed = ["dpd", "sps"];
const trust = ["private", "experience", "delivery"] as const;
const exampleSizes: Size[] = [
  { id: "10x15", short: 10, long: 15 },
  { id: "13x18", short: 13, long: 18 },
  { id: "30x45", short: 30, long: 45 },
  { id: "60x90", short: 60, long: 90 },
];

/** At most four sizes, spread from the smallest to the largest. */
function pickSizes(sizes: Size[]) {
  const unique = [...new Map(sizes.map((s) => [s.short + "x" + s.long, s])).values()]
    .sort((a, b) => a.short * a.long - b.short * b.long);
  if (unique.length <= 4) return unique.length ? unique : exampleSizes;
  return [0, 1, 2, 3].map((n) => unique[Math.round((n * (unique.length - 1)) / 3)]);
}

/** The home page. The shop and the design preview both render this. */
export function HomeView({
  products,
  sizes,
  start,
}: {
  products: Tile[];
  sizes: Size[];
  start: ComponentProps<typeof Link>["href"];
}) {
  const t = useTranslations("Home");
  const print = useTranslations("Print");
  const shop = useTranslations("Shop");
  const open = products.length > 0;
  return (
    <div className="flex w-full flex-col gap-14 md:gap-20">
      <HomeHero sizes={pickSizes(sizes)}>
        <h1 className="display">{t("title")}</h1>
        <p className="max-w-[21rem] text-pretty text-lg leading-normal">
          {open ? t("lead") : shop("closed")}
        </p>
        <Link
          prefetch={false}
          href={open ? start : "/contact"}
          className="btn btn-main"
        >
          {open ? t("start") : shop("contact")}
        </Link>
      </HomeHero>

      {open && (
        <>
          <section>
            <h2 className="section">{t("products")}</h2>
            <ProductTiles products={products} />
          </section>
          <section>
            <h2 className="section">{t("how")}</h2>
            <ol className="grid gap-6 sm:grid-cols-3 sm:gap-5">
              {stepIds.map((step, index) => (
                <li key={step} className="flex flex-col gap-1">
                  <span
                    aria-hidden
                    className="mb-2 h-1 rounded-full"
                    style={{ background: brandColors[index] }}
                  />
                  <h3 className="text-lg font-bold leading-snug">
                    {index + 1}. {print(`steps.${step}`)}
                  </h3>
                  <p className="text-pretty text-[var(--muted)]">
                    {t(`stepText.${step}`)}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}

      <section className="border-t border-[var(--line)] pt-8">
        <div className="grid gap-5 sm:grid-cols-3">
          {trust.map((id) => (
            <div key={id}>
              <h3 className="font-bold">{t(`trust.${id}.title`)}</h3>
              <p className="text-pretty text-[var(--muted)]">
                {t(`trust.${id}.text`)}
              </p>
            </div>
          ))}
        </div>
        <ul
          aria-label={t("carriers")}
          className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4"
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
      </section>
    </div>
  );
}

"use client";

import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useLocale, useTranslations } from "next-intl";
import { useState, type CSSProperties } from "react";
import { Link } from "@/i18n/navigation";
import { sizeLabel, type Size } from "./print";
import { materialOf, Print3D, type Material } from "./print-3d";
import type { Tile } from "./product-tiles";
import { Tilt } from "./tilt";

const looks = ["glossy", "matte", "canvas", "panel"] as const;
type Look = (typeof looks)[number];
const materialFor = (look: Look): Material =>
  look === "canvas" || look === "panel" ? look : "paper";
const photos = ["/family.jpg", "/design/butterfly.jpg"];

/** All sizes side by side at the same scale, in any surface the shop sells. */
export function ProductRange({
  products,
  sizes,
}: {
  products: Tile[];
  /** Smallest first. */
  sizes: Size[];
}) {
  const t = useTranslations("Range");
  const more = useTranslations("Home.stories");
  const locale = useLocale();
  const productFor = (look: Look) =>
    products.find(
      ({ image }) =>
        !image?.endsWith("/custom.jpg") &&
        materialOf(image) === materialFor(look),
    );
  const offered = looks.filter(productFor);
  const [picked, setPicked] = useState<Look>(offered[0]);
  const product = picked && productFor(picked);
  if (!product) return null;
  // The smallest prints are narrower than their labels, which then set the width.
  const largest = Math.max(...sizes.map(({ short }) => short));
  const wide = sizes.filter(({ short }) => short > largest * 0.35);
  const wall = {
    "--count": sizes.length,
    "--small": sizes.length - wide.length,
    "--across": wide.reduce((sum, { short }) => sum + short, 0),
    "--tallest": Math.max(...sizes.map(({ long }) => long)),
  } as CSSProperties;
  return (
    <section className="range">
      <div className="flex flex-col items-start gap-4">
        <header className="home-head !mb-0">
          <h2>{t("title")}</h2>
          <p>{t("text")}</p>
        </header>
        <div
          role="group"
          aria-label={t("looks")}
          className="range-looks w-full"
        >
          {offered.map((look) => (
            <button
              key={look}
              type="button"
              aria-pressed={look === picked}
              onClick={() => setPicked(look)}
              className="choice min-h-12 font-semibold"
            >
              {t(look)}
            </button>
          ))}
        </div>
        <p aria-live="polite" className="text-[var(--muted)]">
          {t(`notes.${picked}`)}
        </p>
        <Link
          prefetch={false}
          href={product.href}
          onClick={product.onClick}
          className="text-link gap-2"
        >
          {more("more")}: {product.name}
          <ArrowRightIcon aria-hidden className="size-4 shrink-0" />
        </Link>
      </div>
      <Tilt className="range-wall">
        <ul
          key={picked}
          aria-label={t("sizes")}
          className="range-prints"
          style={wall}
        >
          {sizes.map((size, index) => (
            <li
              key={size.id}
              style={
                {
                  "--i": index,
                  "--short": size.short,
                  "--long": size.long,
                } as CSSProperties
              }
            >
              <Print3D
                src={photos[index % 2]}
                material={materialFor(picked)}
                finish={picked === "matte" ? "matte" : "glossy"}
                sizes="480px"
                style={
                  { "--depth": depth[materialFor(picked)] } as CSSProperties
                }
              />
              <span className="whitespace-nowrap text-sm font-semibold tabular-nums">
                {sizeLabel(size, locale)}
              </span>
            </li>
          ))}
        </ul>
      </Tilt>
    </section>
  );
}

/** Thinner than up close, so the smallest print doesn't turn into a block. */
const depth: Record<Material, string> = {
  paper: "0px",
  canvas: "12px",
  panel: "7px",
};

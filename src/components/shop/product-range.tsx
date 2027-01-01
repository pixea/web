"use client";

import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useLocale, useTranslations } from "next-intl";
import { useState, type CSSProperties } from "react";
import { Link } from "@/i18n/navigation";
import { sizeLabel } from "./print";
import { materialOf, Print3D, type Material } from "./print-3d";
import type { Tile } from "./product-tiles";
import { Photo } from "./photo";
import { Tilt } from "./tilt";

const photos = {
  panel: ["ridge", "dog", "autumn", "forest"],
  canvas: ["couple", "forest", "hikers", "window"],
  paper: ["autumn", "hikers", "window", "embrace"],
  magnet: ["embrace", "dog", "couple", "autumn"],
};

export function ProductRange({
  product,
  magnet = false,
  action,
}: {
  product: Tile;
  magnet?: boolean;
  action?: string;
}) {
  const available = product.sizes ?? [];
  const t = useTranslations("Range");
  const more = useTranslations("Home.stories");
  const locale = useLocale();
  const material = materialOf(product.image);
  const [detail, setDetail] = useState(false);
  const [matte, setMatte] = useState(false);
  const unique = [
    ...new Map(available.map((s) => [s.short + "x" + s.long, s])).values(),
  ].sort((a, b) => a.short * a.long - b.short * b.long);
  const sizes =
    unique.length <= 4
      ? unique
      : [0, 1, 2, 3].map(
          (n) => unique[Math.round((n * (unique.length - 1)) / 3)],
        );
  if (!sizes.length) return null;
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
          <h3 className="text-3xl font-bold tracking-tight">{product.name}</h3>
          <p>{product.description ?? more(`${material}.text`)}</p>
        </header>
        <div
          role="group"
          aria-label={product.name}
          className="range-looks w-full"
        >
          {material === "paper"
            ? (["glossy", "matte"] as const).map((finish) => (
                <button
                  type="button"
                  key={finish}
                  className="choice min-h-12 font-semibold"
                  aria-pressed={matte === (finish === "matte")}
                  onClick={() => setMatte(finish === "matte")}
                >
                  {t(finish)}
                </button>
              ))
            : (["dimensions", "detail"] as const).map((view) => (
                <button
                  type="button"
                  key={view}
                  className="choice min-h-12 font-semibold"
                  aria-pressed={detail === (view === "detail")}
                  onClick={() => setDetail(view === "detail")}
                >
                  {t(view)}
                </button>
              ))}
        </div>
        <p aria-live="polite" className="text-[var(--muted)]">
          {t(
            `notes.${material === "paper" ? (matte ? "matte" : "glossy") : material}`,
          )}
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <Link
            prefetch={false}
            href={product.href}
            onClick={product.onClick}
            className="btn btn-quiet gap-2"
          >
            {action ?? more("more")}
            <ArrowRightIcon aria-hidden className="size-4 shrink-0" />
          </Link>
          {product.price && <strong>{product.price}</strong>}
        </div>
      </div>
      <Tilt className="range-wall grid items-center">
        {detail && product.image && (
          <Photo
            src={product.image}
            alt={product.name}
            sizes="640px"
            className="inset-0 size-full rounded-2xl"
            style={{ position: "absolute" }}
          />
        )}
        <ul
          aria-hidden={detail}
          aria-label={t("sizes")}
          className={detail ? "range-prints invisible" : "range-prints"}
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
                src={`/design/${photos[magnet ? "magnet" : material][index]}.jpg`}
                material={material}
                finish={matte ? "matte" : "glossy"}
                sizes="480px"
                style={{ "--depth": depth[material] } as CSSProperties}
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

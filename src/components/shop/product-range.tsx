"use client";

import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { materialOf, Print3D } from "./print-3d";
import type { Tile } from "./product-tiles";
import { Photo } from "./photo";
import { Tilt } from "./tilt";

const photos = {
  panel: ["forest", "ridge", "dog"],
  canvas: ["couple", "hikers", "window"],
  paper: ["autumn", "embrace", "dog"],
  magnet: ["embrace", "dog", "couple"],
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
  const t = useTranslations("Range");
  const more = useTranslations("Home.stories");
  const finishLabel = useTranslations("Product.show.paper");
  const material = magnet ? "magnet" : materialOf(product.image);
  const hasFinish = material === "paper" || magnet;
  const [detail, setDetail] = useState(false);
  const [matte, setMatte] = useState(false);
  return (
    <section className="range" data-kind={material}>
      <div className="flex flex-col items-start gap-4">
        <header className="home-head !mb-0">
          <h2>{product.name}</h2>
          <p>
            {product.description ??
              (material === "magnet"
                ? t("magnetText")
                : more(`${material}.text`))}
          </p>
        </header>
        <div
          role="group"
          aria-label={product.name}
          className="range-looks w-full"
        >
          {hasFinish
            ? (["glossy", "matte"] as const).map((finish) => (
                <button
                  type="button"
                  key={finish}
                  className="choice min-h-12 font-semibold"
                  aria-pressed={matte === (finish === "matte")}
                  onClick={() => setMatte(finish === "matte")}
                >
                  {magnet ? finishLabel(finish) : t(finish)}
                </button>
              ))
            : (["preview", "detail"] as const).map((view) => (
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
          {t(`notes.${hasFinish ? (matte ? "matte" : "glossy") : material}`)}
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
        <div
          aria-hidden
          className={detail ? "range-prints invisible" : "range-prints"}
        >
          {photos[material].map((photo) => (
            <Print3D
              key={photo}
              src={`/design/${photo}.jpg`}
              material={material}
              finish={matte ? "matte" : "glossy"}
              sizes="(max-width: 640px) 42vw, 320px"
            />
          ))}
        </div>
      </Tilt>
    </section>
  );
}

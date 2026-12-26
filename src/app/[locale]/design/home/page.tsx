"use client";

import { useEffect, useState } from "react";
import { brandColors } from "@/components/shop/color-strip";
import { PrintRoom } from "@/components/shop/print-room";
import { ProductTile } from "@/components/shop/product-tile";
import { Link } from "@/i18n/routing";
import { mainButton, sizeLabel } from "../parts";
import { printed, products, samplePhotos, sizes } from "../sample";
import { useCopy, useDesign } from "../state";

const heading = "mb-5 !text-2xl md:!text-[1.75rem] !tracking-[-.03em]";

export default function HomeScreen() {
  const { t, money } = useCopy();
  const { startProduct } = useDesign();
  const [ready, setReady] = useState(false);
  // Opens on the smallest print. Once the photo is in, steps back to the largest.
  const [size, setSize] = useState<string>();
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => setSize((now) => now ?? "60x90"), 900);
    return () => clearTimeout(timer);
  }, [ready]);
  const shown = size ?? "10x15";

  return (
    <div className="flex flex-col gap-14 md:gap-20">
      <section className="relative overflow-hidden rounded-[1.5rem] md:h-[34rem]">
        <PrintRoom
          priority
          onReady={() => setReady(true)}
          src={samplePhotos[1].src}
          alt={t.home.photo}
          scale={t.photos.scale}
          product="panel"
          {...printed(samplePhotos[1], shown)}
          className="h-[19rem] [--y:41%] sm:h-[27rem] sm:[--zoom:1.25] md:!absolute md:inset-0 md:h-auto md:[--x:70%] md:[--y:54%] md:[--zoom:1.72]"
        />
        <div className="relative flex flex-col items-start gap-4 bg-[var(--surface)] p-6 sm:p-10 md:h-full md:max-w-[25rem] md:justify-center md:bg-transparent">
          <h1 className="display">{t.home.title}</h1>
          <p className="max-w-[21rem] text-pretty text-lg leading-normal">
            {t.home.lead}
          </p>
          <Link
            href="/design/photos"
            className={mainButton}
            onClick={() => startProduct("prints")}
          >
            {t.home.start}
          </Link>
        </div>
        <div
          role="group"
          aria-label={t.home.try}
          className="absolute inset-x-3 top-[15rem] grid grid-cols-4 rounded-[0.875rem] bg-[var(--page)] p-1 shadow-lg xs:inset-x-auto xs:left-1/2 xs:-translate-x-1/2 sm:top-[22.75rem] md:left-auto md:right-6 md:top-6 md:translate-x-0"
        >
          {sizes.map(({ id }) => (
            <button
              key={id}
              type="button"
              aria-label={sizeLabel(id)}
              aria-pressed={id === shown}
              onClick={() => setSize(id)}
              className="press min-h-11 whitespace-nowrap rounded-[0.625rem] text-sm font-semibold tabular-nums aria-pressed:bg-[var(--ink)] aria-pressed:text-[var(--page)] xs:px-3.5"
            >
              {id.replace("x", " × ")}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 className={heading}>{t.home.products}</h2>
        <ul className="grid gap-x-5 gap-y-7 sm:grid-cols-2 sm:grid-rows-2">
          {products.map(({ id, image, prices }, index) => (
            <li key={id} className={index === 0 ? "sm:row-span-2" : undefined}>
              <Link
                href="/design/photos"
                className="block h-full"
                onClick={() => startProduct(id)}
              >
                <ProductTile
                  image={image}
                  name={t.products[id][0]}
                  description={t.products[id][1]}
                  price={`${t.home.from} ${money(prices[0])}`}
                />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className={heading}>{t.home.how}</h2>
        <ol className="grid gap-6 sm:grid-cols-3 sm:gap-5">
          {t.steps.map((step, index) => (
            <li key={step} className="flex flex-col gap-1">
              <span
                aria-hidden
                className="mb-2 h-1 rounded-full"
                style={{ background: brandColors[index] }}
              />
              <h3 className="text-lg font-bold leading-snug">
                {index + 1}. {step}
              </h3>
              <p className="text-pretty text-[var(--muted)]">
                {t.home.stepText[index]}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid gap-5 border-t border-[var(--line)] pt-8 sm:grid-cols-3">
        {t.home.trust.map(([title, text]) => (
          <div key={title}>
            <h3 className="font-bold">{title}</h3>
            <p className="text-pretty text-[var(--muted)]">{text}</p>
          </div>
        ))}
      </section>
    </div>
  );
}

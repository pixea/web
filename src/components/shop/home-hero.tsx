"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";
import { printed, sizeLabel, type Size } from "./print";
import { PrintRoom } from "./print-room";

const photo = { src: "/family.jpg", width: 640, height: 427 };

export function HomeHero({
  sizes,
  children,
}: {
  /** Smallest first. */
  sizes: Size[];
  children: ReactNode;
}) {
  const t = useTranslations("Home");
  const locale = useLocale();
  const [ready, setReady] = useState(false);
  // Opens on the smallest print. Once the photo is in, steps back to the largest.
  const [picked, setPicked] = useState<string>();
  const largest = sizes[sizes.length - 1];
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(
      () => setPicked((now) => now ?? largest.id),
      900,
    );
    return () => clearTimeout(timer);
  }, [ready, largest.id]);
  const shown = sizes.find(({ id }) => id === picked) ?? sizes[0];

  return (
    <section className="relative overflow-hidden rounded-[1.5rem] md:h-[34rem]">
      <PrintRoom
        priority
        onReady={() => setReady(true)}
        src={photo.src}
        alt={t("photo")}
        product="panel"
        {...printed(photo, shown)}
        className="h-[19rem] [--y:41%] sm:h-[27rem] sm:[--zoom:1.25] md:!absolute md:inset-0 md:h-auto md:[--x:70%] md:[--y:54%] md:[--zoom:1.72]"
      />
      <div className="relative flex flex-col items-start gap-4 bg-[var(--surface)] p-6 sm:p-10 md:h-full md:max-w-[25rem] md:justify-center md:bg-transparent">
        {children}
      </div>
      {sizes.length > 1 && (
        <div
          role="group"
          aria-label={t("try")}
          className="absolute inset-x-3 top-[15rem] grid auto-cols-fr grid-flow-col rounded-[0.875rem] bg-[var(--page)] p-1 shadow-lg xs:inset-x-auto xs:left-1/2 xs:-translate-x-1/2 sm:top-[22.75rem] md:left-auto md:right-6 md:top-6 md:translate-x-0"
        >
          {sizes.map((size) => (
            <button
              key={size.id}
              type="button"
              aria-label={sizeLabel(size, locale) + " cm"}
              aria-pressed={size === shown}
              onClick={() => setPicked(size.id)}
              className="press min-h-11 whitespace-nowrap rounded-[0.625rem] text-sm font-semibold tabular-nums aria-pressed:bg-[var(--ink)] aria-pressed:text-[var(--page)] xs:px-3.5"
            >
              {sizeLabel(size, locale)}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

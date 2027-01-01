"use client";

import { useId, useState } from "react";
import Image from "next/image";
import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";
import { colour, defaultStudioColours, fonts, theme } from "@/studios/identity";
import type { StyleOption } from "@/studios/style-options";

export type Draft = Omit<StyleOption, "title" | "reason">;
export type PreviewContext = {
  sk: boolean;
  image: string;
  address: string;
  root: string;
};
export const typeNames = (sk: boolean) => ({
  modern: sk ? "Moderné" : "Modern",
  classic: sk ? "Klasické" : "Classic",
  minimal: sk ? "Jednoduché" : "Minimal",
});
function Colour({
  label,
  name,
  value,
  change,
}: {
  label: string;
  name: keyof typeof defaultStudioColours;
  value: string;
  change: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div className="mt-1 flex min-h-11 items-center gap-2 rounded-xl border border-gray-7 px-2 focus-within:ring-2">
        <input
          type="color"
          aria-label={label}
          value={colour.test(value) ? value : defaultStudioColours[name]}
          className="size-8 shrink-0 cursor-pointer rounded-lg"
          onChange={(event) => change(event.target.value)}
        />
        <input
          id={id}
          name={name}
          required
          pattern="#[a-fA-F0-9]{6}"
          maxLength={7}
          spellCheck={false}
          className="min-w-0 w-full bg-transparent font-mono text-sm uppercase outline-none"
          value={value}
          onChange={(event) => change(event.target.value)}
        />
      </div>
    </div>
  );
}

export function LivePreview({
  sk,
  image,
  address,
  root,
  draft,
}: PreviewContext & { draft: Draft }) {
  const [shop, setShop] = useState(false);
  const styles = theme(draft);
  const { name: studio, tagline } = draft;
  return (
    <div className="grid min-w-0 content-start gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>{sk ? "Živý náhľad" : "Live preview"}</h2>
        <div className="flex rounded-xl bg-gray-2 p-1 text-sm font-medium">
          {[false, true].map((value) => (
            <button
              type="button"
              key={String(value)}
              aria-pressed={shop === value}
              onClick={() => setShop(value)}
              className="min-h-9 rounded-lg px-2 sm:px-3 aria-pressed:bg-gray-1 aria-pressed:shadow-sm"
            >
              {value
                ? sk
                  ? "Obchod"
                  : "Storefront"
                : sk
                  ? "Galéria"
                  : "Gallery"}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-2xl border border-gray-6 shadow-sm">
        <div className="flex items-center justify-center gap-1.5 bg-gray-2 px-4 py-2 text-sm text-gray-11">
          <span className="truncate">
            {address ? address + "." : ""}
            {root}
          </span>
        </div>
        <div
          style={styles}
          className="studio-preview px-3 pb-4 text-center sm:px-5 sm:pb-5"
        >
          <div className="flex min-h-16 sm:min-h-20 items-center justify-center gap-3 py-3">
            {image && (
              <Image
                unoptimized
                width={60}
                height={44}
                className="h-11 w-14 object-contain"
                src={image}
                alt=""
              />
            )}
            <div className="min-w-0 break-words">
              <div className="studio-title text-2xl leading-tight">
                {studio || (sk ? "Vaše štúdio" : "Your studio")}
              </div>
              {tagline && <div className="mt-1 text-sm">{tagline}</div>}
            </div>
          </div>
          <Image
            unoptimized
            width={600}
            height={270}
            src={shop ? "/products/photo.jpg" : "/family.jpg"}
            className="aspect-[2.4] w-full rounded-xl object-cover"
            alt=""
          />
          <p className="studio-title mt-3 text-2xl sm:text-3xl">
            {shop
              ? sk
                ? "Vytlačte si spomienky"
                : "Print your memories"
              : sk
                ? "Rodina Nováková"
                : "The Novák family"}
          </p>
          <span className="btn btn-main mt-3">
            {!shop && <ArrowDownTrayIcon className="size-5" aria-hidden />}
            {shop
              ? sk
                ? "Objednať"
                : "Start an order"
              : sk
                ? "Stiahnuť všetko"
                : "Download all"}
          </span>
        </div>
      </div>
    </div>
  );
}

export function StyleFields({
  sk,
  draft,
  change,
}: {
  sk: boolean;
  draft: Draft;
  change: (changes: Partial<Draft>) => void;
}) {
  const { accent, background, typography } = draft;
  const names = typeNames(sk);
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Colour
          label={sk ? "Farba značky" : "Accent colour"}
          name="accent"
          value={accent}
          change={(accent) => change({ accent })}
        />
        <Colour
          label={sk ? "Odtieň pozadia" : "Background tint"}
          name="background"
          value={background}
          change={(background) => change({ background })}
        />
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">
          {sk ? "Písmo nadpisov" : "Heading style"}
        </legend>
        <div className="grid grid-cols-3 gap-2">
          {fonts.map((key) => (
            <label
              key={key}
              className="cursor-pointer rounded-xl border border-gray-6 px-0.5 py-2 text-center sm:px-2 has-[:checked]:border-blue-9 has-[:checked]:bg-[var(--tint)] has-[:focus-visible]:outline"
            >
              <input
                type="radio"
                className="sr-only"
                name="typography"
                value={key}
                checked={typography === key}
                onChange={() => change({ typography: key })}
              />
              <span
                aria-hidden
                style={theme({ accent, background, typography: key })}
                className="studio-title block text-2xl"
              >
                Aa
              </span>
              <span className="text-xs sm:text-sm">{names[key]}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

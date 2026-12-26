"use client";

import { Button } from "@radix-ui/themes";
import { useState, type ReactNode } from "react";
import { ColorStrip } from "@/components/shop/color-strip";
import { Copies } from "@/components/shop/copies";
import { OrderSteps } from "@/components/shop/order-steps";
import { PrintPile } from "@/components/shop/print-pile";
import { SizePicker } from "@/components/shop/size-picker";
import { SizePreview } from "@/components/shop/size-preview";
import { Link } from "@/i18n/routing";
import { Field } from "./field";
import { h1, h2, mainButton } from "./parts";
import { printed, samplePhotos, sizes } from "./sample";
import { useCopy } from "./state";

const swatches = [
  "bg-blue-9",
  "bg-pink-9",
  "bg-yellow-9",
  "bg-gray-12",
  "bg-blue-3",
  "bg-gray-3",
];

function Part({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-gray-6 py-8">
      <h2 className={h2}>{title}</h2>
      {note && <p className="max-w-2xl text-gray-11">{note}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export default function LibraryScreen() {
  const { t } = useCopy();
  const l = t.library;
  const [size, setSize] = useState("30x45");
  const [copies, setCopies] = useState(1);
  return (
    <>
      <header className="mb-10 flex flex-col items-start gap-5">
        <h1 className={h1}>{l.title}</h1>
        <p className="max-w-2xl text-xl">{l.lead}</p>
        <Button size="4" className={mainButton} asChild>
          <Link href="/design/home">{l.open}</Link>
        </Button>
      </header>
      <Part title={l.colors} note={l.colorsNote}>
        <ColorStrip className="mb-6 h-2" />
        <ul className="grid grid-cols-2 gap-4 xs:grid-cols-3 md:grid-cols-6">
          {swatches.map((color, index) => (
            <li key={color}>
              <span
                className={"mb-2 block h-20 rounded-4 border border-gray-6 " + color}
              />
              {t.colors[index]}
            </li>
          ))}
        </ul>
      </Part>
      <Part title={l.type} note={l.typeNote}>
        <div className="flex flex-col gap-4">
          <p className="font-[family-name:var(--heading-font-family)] text-5xl font-bold tracking-tight md:text-6xl">
            {l.headline}
          </p>
          <p className="font-[family-name:var(--heading-font-family)] text-2xl font-bold">
            {l.heading}
          </p>
          <p>{l.body}</p>
          <p className="text-base text-gray-11">{l.secondary}</p>
        </div>
      </Part>
      <Part title={l.buttons} note={l.buttonsNote}>
        <div className="flex flex-wrap gap-4">
          <Button size="4" className={mainButton}>
            {l.main}
          </Button>
          <Button size="4" variant="outline" className="h-14">
            {l.other}
          </Button>
          <Button size="4" className={mainButton} disabled>
            {l.disabled}
          </Button>
        </div>
      </Part>
      <Part title={l.form}>
        <div className="grid gap-6 sm:grid-cols-2">
          <Field label={t.delivery.name} />
          <Field label={t.delivery.email} error={t.delivery.invalidEmail} />
        </div>
      </Part>
      <Part title={l.parts}>
        <div className="flex flex-col gap-10">
          <OrderSteps label={t.progress} steps={t.steps} current={1} />
          <div className="grid gap-10 md:grid-cols-2">
            <SizePreview
              src={samplePhotos[0].src}
              alt={t.photos.select}
              {...printed(samplePhotos[0], size)}
            />
            <div className="flex flex-col gap-8">
              <SizePicker
                label={t.photos.size}
                value={size}
                onChange={setSize}
                options={sizes.map(({ id }) => ({
                  id,
                  label: id.replace("x", " × ") + " cm",
                }))}
              />
              <Copies
                value={copies}
                onChange={setCopies}
                labels={{
                  group: t.photos.copies,
                  fewer: t.photos.fewer,
                  more: t.photos.more,
                }}
              />
              <PrintPile photos={samplePhotos} />
            </div>
          </div>
        </div>
      </Part>
    </>
  );
}

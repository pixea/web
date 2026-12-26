"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { ColorStrip } from "@/components/shop/color-strip";
import { Copies } from "@/components/shop/copies";
import { Field } from "@/components/shop/field";
import { OrderSteps } from "@/components/shop/order-steps";
import { printed } from "@/components/shop/print";
import { PrintPile } from "@/components/shop/print-pile";
import { PrintRoom } from "@/components/shop/print-room";
import { SizePicker } from "@/components/shop/size-picker";
import { stepIds } from "@/components/shop/steps";
import { Link } from "@/i18n/routing";
import { Contrast } from "./contrast";
import { Mockup } from "./frame";
import { getSize, samplePhotos, sizes } from "./sample";
import { useCopy } from "./state";

function Part({
  title,
  note,
  mockup,
  children,
}: {
  title: string;
  note?: string;
  mockup?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-x-10 gap-y-4 border-t border-[var(--line)] py-8 md:grid-cols-[15rem_minmax(0,1fr)]">
      <div>
        <h2>{title}</h2>
        {note && (
          <p className="mt-1 text-pretty text-sm text-[var(--muted)]">{note}</p>
        )}
      </div>
      <div className="min-w-0">
        {mockup ? <Mockup>{children}</Mockup> : children}
      </div>
    </section>
  );
}

export default function LibraryScreen() {
  const { t } = useCopy();
  const l = t.library;
  const home = useTranslations("Home");
  const print = useTranslations("Print");
  const [size, setSize] = useState("30x45");
  const [copies, setCopies] = useState(1);
  const [photo, setPhoto] = useState(0);
  return (
    <>
      <header className="mb-8 flex flex-col items-start gap-4">
        <h1 className="display">{l.title}</h1>
        <p className="max-w-xl text-pretty text-lg">{l.lead}</p>
        <Link href="/design/home" className="btn btn-main">
          {l.open}
        </Link>
      </header>
      <Part mockup title={l.room} note={l.roomNote}>
        <PrintRoom
          src={samplePhotos[photo].src}
          alt={home("photo")}
          {...printed(samplePhotos[photo], getSize(size))}
          className="aspect-[4/3] rounded-[1.25rem] xs:aspect-[16/10]"
        />
        <div className="mt-4 grid items-start gap-4 xs:grid-cols-[minmax(0,1fr)_auto]">
          <SizePicker
            value={size}
            onChange={setSize}
            options={sizes}
          />
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => setPhoto((n) => (n + 1) % samplePhotos.length)}
          >
            {l.swap}
          </button>
        </div>
      </Part>
      <Part title={l.colors} note={l.colorsNote}>
        <ColorStrip className="mb-5 h-1.5 overflow-hidden rounded-full" />
        <Contrast />
      </Part>
      <Part title={l.type} note={l.typeNote}>
        <div className="flex flex-col gap-3">
          <p className="display font-[family-name:var(--heading-font-family)] font-bold">
            {l.headline}
          </p>
          <h2>{l.heading}</h2>
          <p>{l.body}</p>
          <p className="text-sm text-[var(--muted)]">{l.secondary}</p>
        </div>
      </Part>
      <Part mockup title={l.buttons} note={l.buttonsNote}>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-main">
            {l.main}
          </button>
          <button type="button" className="btn btn-quiet">
            {l.other}
          </button>
          <button type="button" className="btn btn-main" disabled>
            {l.disabled}
          </button>
          <button type="button" className="text-link">
            {l.link}
          </button>
        </div>
      </Part>
      <Part mockup title={l.form}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.delivery.name} />
          <Field label={t.delivery.email} error={t.delivery.invalidEmail} />
        </div>
      </Part>
      <Part mockup title={l.parts}>
        <div className="flex flex-col gap-7">
          <OrderSteps
            label={print("progress")}
            steps={stepIds.map((id) => print(`steps.${id}`))}
            current={1}
          />
          <div className="flex flex-wrap items-center gap-8">
            <Copies value={copies} onChange={setCopies} />
            <PrintPile photos={samplePhotos} />
          </div>
        </div>
      </Part>
    </>
  );
}

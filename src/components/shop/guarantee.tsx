"use client";

import { Dialog } from "@radix-ui/themes";
import { ShieldCheckIcon } from "@heroicons/react/24/outline";
import { useLocale, useTranslations } from "next-intl";
import type { Locales } from "@/i18n/locales";
import { cn } from "@/lib/utils";
import { Photo } from "./photo";

// Where the QR code on each official notice leads.
const portal: Record<Locales, string> = {
  en: "https://europa.eu/youreurope/citizens/consumers/shopping/guarantees/index_en.htm",
  sk: "https://europa.eu/youreurope/citizens/consumers/shopping/guarantees-returns/index_sk.htm",
};

/** Opens the EU's official notice on the legal guarantee. Its file must stay
 *  exactly as published: no recolouring, cropping or added text. */
export function GuaranteeNotice({ className }: { className?: string }) {
  const t = useTranslations("Guarantee");
  const order = useTranslations("Order");
  const locale = useLocale() as Locales;
  return (
    <Dialog.Root>
      <Dialog.Trigger>
        <button type="button" className={cn("text-left", className)}>
          {t("open")}
        </button>
      </Dialog.Trigger>
      <Dialog.Content maxWidth="720px" className="max-sm:!p-4">
        <Dialog.Title mb="1">{t("open")}</Dialog.Title>
        <Dialog.Description className="text-sm text-[var(--muted)]">
          {t("about")}
        </Dialog.Description>
        {/* On a phone the notice keeps a readable size and slides sideways. */}
        <div
          tabIndex={0}
          role="group"
          aria-label={t("notice")}
          className="mt-4 w-0 min-w-full overflow-x-auto border border-[var(--line)]"
        >
          <Photo
            unoptimized
            src={`/legal/guarantee-${locale}.svg`}
            alt={t("text")}
            className="block aspect-[595.28/841.89] w-full min-w-[38rem]"
            imageClassName="object-contain"
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <a href={portal[locale]} target="_blank" className="text-link">
            {t("more")}
          </a>
          <a
            href={`/legal/guarantee-${locale}.pdf`}
            target="_blank"
            className="text-link"
          >
            {t("file")}
          </a>
          <Dialog.Close>
            <button type="button" className="btn btn-main">
              {order("close")}
            </button>
          </Dialog.Close>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}

/** What a customer should know about prints made only for them. */
export function MadeForYou({ className }: { className?: string }) {
  const t = useTranslations("Guarantee");
  return (
    <div className={cn("flex items-start gap-3 text-sm", className)}>
      <ShieldCheckIcon
        aria-hidden
        className="mt-0.5 size-5 shrink-0 text-[var(--link)]"
      />
      <div>
        <p className="text-pretty">{t("made")}</p>
        <GuaranteeNotice className="text-link" />
      </div>
    </div>
  );
}

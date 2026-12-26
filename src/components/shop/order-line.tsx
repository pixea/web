import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { sizeLabel, type Size } from "./print";
import { PrintPile } from "./print-pile";

export function OrderLine({
  name,
  size,
  photos,
  count = photos.length,
  copies,
  price,
  actions,
}: {
  name: string;
  size?: Size;
  photos: { id: string; src?: string }[];
  count?: number;
  copies: number;
  price: number;
  actions: ReactNode;
}) {
  const t = useTranslations("Print");
  const locale = useLocale();
  const format = useFormatter();
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-[var(--line)] py-3">
      <PrintPile photos={photos} />
      <div className="min-w-44 flex-1">
        <h2 className="break-words">{name}</h2>
        <p className="text-[var(--muted)]">
          {size ? (
            sizeLabel(size, locale) + " cm"
          ) : (
            <strong className="text-[var(--danger)]">{t("noSize")}</strong>
          )}
          , {t("photoCount", { count })}, {t("copyCount", { count: copies })}
        </p>
        <div className="flex gap-5 text-sm">{actions}</div>
      </div>
      <strong className="ml-auto text-lg tabular-nums">
        {format.number(price, { style: "currency", currency: "EUR" })}
      </strong>
    </li>
  );
}

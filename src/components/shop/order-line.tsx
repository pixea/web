import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Photo } from "./photo";
import { PhotoIcon } from "@heroicons/react/24/outline";

export type LinePhoto = {
  id: string;
  name: string;
  src?: string;
  /** Left out when all photos make one product. */
  copies?: number;
  crop?: { x: number; y: number; ratio: number };
};

export function OrderLine({
  name,
  details,
  error,
  note,
  photos,
  price,
  actions,
}: {
  name: string;
  details: string[];
  error?: string;
  /** Something to know before ordering. It doesn't stop the order. */
  note?: string;
  photos: LinePhoto[];
  price?: ReactNode;
  actions: ReactNode;
}) {
  const t = useTranslations("OrderItem");
  const rows = photos.map(({ id, name, src, copies, crop }) => (
    <li key={id} className="flex items-center gap-3.5">
      {src ? (
        <Photo
          src={src}
          alt=""
          sizes="64px"
          position={crop}
          style={
            crop
              ? {
                  width: Math.min(64, 48 * crop.ratio),
                  aspectRatio: crop.ratio,
                }
              : undefined
          }
          className={
            crop ? "shrink-0 rounded-sm" : "h-12 w-16 shrink-0 rounded-lg"
          }
        />
      ) : (
        <span className="photo h-12 w-16 shrink-0 rounded-lg bg-[var(--surface)]">
          <PhotoIcon aria-hidden className="photo-missing" />
        </span>
      )}
      <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
        {name}
      </span>
      {copies !== undefined && (
        <span className="shrink-0 text-sm font-semibold tabular-nums">
          {t("copyCount", { count: copies })}
        </span>
      )}
    </li>
  ));
  return (
    <section className="border-b border-[var(--line)] pb-3 [overflow-wrap:anywhere]">
      <div className="mb-3.5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2>{name}</h2>
          {details.map((detail) => (
            <p key={detail} className="text-sm text-[var(--muted)]">
              {detail}
            </p>
          ))}
          {note && (
            <p className="text-sm font-medium text-[var(--danger)]">{note}</p>
          )}
          {error && (
            <p className="text-sm font-medium text-[var(--danger)]">{error}</p>
          )}
        </div>
        {price && (
          <strong className="shrink-0 text-xl leading-tight tabular-nums">
            {price}
          </strong>
        )}
      </div>
      <ul className="grid gap-2.5">{rows.slice(0, 4)}</ul>
      {rows.length > 4 && (
        <details>
          <summary className="text-link !list-item cursor-pointer py-2.5 text-sm">
            {t("showMore", { count: rows.length - 4 })}
          </summary>
          <ul className="grid gap-2.5">{rows.slice(4)}</ul>
        </details>
      )}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-6">
        {actions}
      </div>
    </section>
  );
}

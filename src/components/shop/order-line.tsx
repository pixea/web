import { InformationCircleIcon, PhotoIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Alert } from "./alert";
import { Photo } from "./photo";

export type LinePhoto = {
  id: string;
  name: string;
  src?: string;
  /** Left out when all photos make one product. */
  copies?: number;
  crop?: { x: number; y: number; ratio: number };
};

function LinePhotoRow({
  name,
  src,
  crop,
  copyLabel,
}: LinePhoto & { copyLabel?: string }) {
  return (
    <li className="flex items-center gap-3.5 py-2.5">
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
        <span className="photo h-12 w-16 shrink-0 rounded-lg bg-[var(--page)]">
          <PhotoIcon aria-hidden className="photo-missing" />
        </span>
      )}
      <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
        {name}
      </span>
      {copyLabel && (
        <span className="shrink-0 text-sm font-semibold tabular-nums">
          {copyLabel}
        </span>
      )}
    </li>
  );
}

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
  const rows = photos.map((photo) => (
    <LinePhotoRow
      key={photo.id}
      {...photo}
      copyLabel={
        photo.copies !== undefined
          ? t("copyCount", { count: photo.copies })
          : undefined
      }
    />
  ));
  return (
    <section className="order-line [overflow-wrap:anywhere]">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2>{name}</h2>
          {details.length > 0 && (
            <div className="mt-0.5 grid gap-0.5">
              {details.map((detail) => (
                <p key={detail} className="text-sm text-[var(--muted)]">
                  {detail}
                </p>
              ))}
            </div>
          )}
        </div>
        {price && (
          <strong className="shrink-0 text-xl leading-tight tabular-nums">
            {price}
          </strong>
        )}
      </div>
      {(note || error) && (
        <div className="grid gap-2">
          {note && (
            <p
              role="status"
              className="flex gap-2.5 rounded-[0.875rem] bg-[var(--tint)] px-3.5 py-2.5 text-sm"
            >
              <InformationCircleIcon
                aria-hidden
                className="mt-0.5 size-5 shrink-0 text-[var(--link)]"
              />
              <span className="min-w-0">{note}</span>
            </p>
          )}
          {error && <Alert>{error}</Alert>}
        </div>
      )}
      {photos.length > 0 && (
        <div className="order-line-photos">
          <ul className="divide-y divide-[var(--line)]">{rows.slice(0, 4)}</ul>
          {rows.length > 4 && (
            <details>
              <summary className="text-link !list-item cursor-pointer py-2.5 text-sm">
                {t("showMore", { count: rows.length - 4 })}
              </summary>
              <ul className="divide-y divide-[var(--line)]">{rows.slice(4)}</ul>
            </details>
          )}
        </div>
      )}
      <div className="order-line-actions flex flex-wrap items-center gap-x-6">
        {actions}
      </div>
    </section>
  );
}

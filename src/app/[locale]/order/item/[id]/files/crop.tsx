import Image from "next/image";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import {
  centered,
  cropArea,
  toCm,
  type Crop,
  type PhotoFit,
} from "@/utils/photo-fit";

type Props = {
  fit: PhotoFit;
  src: string;
  name: string;
  initial?: Crop;
  onSave: (crop: Crop) => Promise<boolean>;
  onCancel: () => void;
};

export function CropEditor({
  fit,
  src,
  name,
  initial = centered,
  onSave,
  onCancel,
}: Props) {
  const t = useTranslations("PhotoCheck");
  const format = useFormatter();
  const order = useTranslations("Order");
  const horizontal = !!fit.trimX;
  const [offset, setOffset] = useState(initial[horizontal ? "x" : "y"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const drag = useRef<
    { start: number; offset: number; distance: number } | undefined
  >(undefined);
  const position = horizontal ? { x: offset, y: 50 } : { x: 50, y: offset };
  const crop = cropArea(fit, position);
  const ratio = crop.width / crop.height;
  const trimmed = horizontal
    ? fit.overflowX / crop.width
    : fit.overflowY / crop.height;

  return (
    <div className="grid w-full gap-4">
      <div
        className="relative mx-auto w-full touch-none cursor-grab select-none overflow-hidden rounded-lg bg-[var(--surface)] active:cursor-grabbing"
        style={{ aspectRatio: ratio, maxWidth: 46 * ratio + "dvh" }}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0 || busy) return;
          const target = event.currentTarget;
          target.setPointerCapture(event.pointerId);
          drag.current = {
            offset,
            start: horizontal ? event.clientX : event.clientY,
            distance:
              trimmed * (horizontal ? target.clientWidth : target.clientHeight),
          };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (
            !event.isPrimary ||
            !start ||
            !event.currentTarget.hasPointerCapture(event.pointerId)
          )
            return;
          const delta =
            (horizontal ? event.clientX : event.clientY) - start.start;
          setOffset(
            Math.max(
              0,
              Math.min(
                100,
                Math.round(
                  (start.offset - (100 * delta) / start.distance) * 10,
                ) / 10,
              ),
            ),
          );
        }}
        onLostPointerCapture={() => {
          drag.current = undefined;
        }}
      >
        <Image
          unoptimized
          draggable={false}
          src={src}
          alt={name}
          fill
          className="pointer-events-none object-cover"
          style={{ objectPosition: position.x + "% " + position.y + "%" }}
        />
      </div>
      <div className="grid gap-1">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span>{t(horizontal ? "dragX" : "dragY")}</span>
          <button
            type="button"
            className="text-link shrink-0"
            disabled={busy}
            onClick={() => setOffset(50)}
          >
            {t("resetCrop")}
          </button>
        </div>
        <input
          type="range"
          min="0"
          max="100"
          step="0.1"
          value={offset}
          disabled={busy}
          aria-label={t("position")}
          aria-valuetext={t(horizontal ? "leftRight" : "topBottom", {
            start: format.number(toCm(horizontal ? crop.left : crop.top, fit)),
            end: format.number(
              toCm(horizontal ? crop.right : crop.bottom, fit),
            ),
          })}
          className="h-11 w-full accent-[var(--action)]"
          onChange={(event) => setOffset(event.target.valueAsNumber)}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {t("stale")}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          className="text-link"
          disabled={busy}
          onClick={onCancel}
        >
          {order("cancel")}
        </button>
        <button
          type="button"
          className="btn btn-main"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            if (await onSave(position)) {
              setBusy(false);
              return;
            }
            setBusy(false);
            setError(true);
          }}
        >
          {t("saveCrop")}
        </button>
      </div>
    </div>
  );
}

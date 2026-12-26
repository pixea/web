import { PhotoIcon } from "@heroicons/react/24/outline";
import { Button, Dialog } from "@radix-ui/themes";
import { useLocale } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { sizeLabel, toSize } from "@/components/shop/print";
import styles from "./example.module.css";

function FramedPhoto({
  photo,
  crop,
  dimensions,
}: {
  photo: HTMLImageElement;
  crop?: { x: number; y: number };
  dimensions: number[];
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [result, setResult] = useState<"ready" | "failed">();
  const sk = useLocale() === "sk";
  const [width, height] = dimensions;
  const { x = 50, y = 50 } = crop ?? {};

  useEffect(() => {
    let active = true;
    async function paint() {
      try {
        const image = await createImageBitmap(photo, {
          resizeWidth: 900,
          resizeQuality: "high",
        });
        try {
          const el = canvas.current;
          if (!active || !el) return;
          const ctx = el.getContext("2d");
          if (!ctx) throw Error();
          const ratio = Math.max(width, height) / Math.min(width, height);
          const landscape = image.width >= image.height;
          el.width = landscape ? 900 : Math.round(900 / ratio);
          el.height = landscape ? Math.round(900 / ratio) : 900;
          const scale = Math.max(
            el.width / image.width,
            el.height / image.height,
          );
          const w = scale * image.width,
            h = scale * image.height;
          ctx.drawImage(
            image,
            ((el.width - w) * x) / 100,
            ((el.height - h) * y) / 100,
            w,
            h,
          );
          setResult("ready");
        } finally {
          image.close();
        }
      } catch {
        if (active) setResult("failed");
      }
    }
    void paint();
    return () => {
      active = false;
    };
  }, [photo, width, height, x, y]);

  return (
    <>
      <div className={styles.wall}>
        {result !== "ready" && (
          <p role="status">
            {result === "failed"
              ? sk
                ? "Ukážku sa nepodarilo zobraziť. V objednávke môžete pokračovať."
                : "Example unavailable. You can still order this photo."
              : sk
                ? "Pripravujeme ukážku…"
                : "Preparing example…"}
          </p>
        )}
        <canvas
          ref={canvas}
          hidden={result !== "ready"}
          aria-label={photo.alt}
          role="img"
        />
      </div>
      <Dialog.Description color="gray" size="2">
        {sk
          ? "Ilustračná ukážka. Výtlačok sa môže líšiť. Rám nie je súčasťou objednávky."
          : "Illustration only. Your print may look different. Frame not included."}
      </Dialog.Description>
    </>
  );
}

export default function Example({
  photo,
  crop,
  dimensions,
}: {
  photo: HTMLImageElement;
  crop?: { x: number; y: number };
  dimensions: number[];
}) {
  const sk = useLocale() === "sk";
  return (
    <Dialog.Root>
      <Dialog.Trigger>
        <button type="button" className="text-link gap-1.5">
          <PhotoIcon className="size-5" aria-hidden />
          {sk ? "Ukážka v ráme" : "See it framed"}
        </button>
      </Dialog.Trigger>
      <Dialog.Content maxWidth="580px">
        <Dialog.Title mb="1">
          {sk ? "Ukážka fotografie" : "Print example"}
        </Dialog.Title>
        <p className="text-sm text-gray-11 break-all mb-4">
          {photo.alt} · {sizeLabel(toSize(dimensions), sk ? "sk" : "en")} cm
        </p>
        <FramedPhoto crop={crop} photo={photo} dimensions={dimensions} />
        <Dialog.Close>
          <Button type="button" size="3" className="mt-4 float-right">
            {sk ? "Späť k objednávke" : "Back to order"}
          </Button>
        </Dialog.Close>
      </Dialog.Content>
    </Dialog.Root>
  );
}

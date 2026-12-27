"use client";

import Image from "next/image";
import { useState, type ReactElement } from "react";
import { MagnifyingGlassPlusIcon } from "@heroicons/react/24/outline";
import { Button, Dialog } from "@radix-ui/themes";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { OrderItemFilePayload } from "@/db/validation";
import { photoFit, cropArea, printCrop, toCm } from "@/utils/photo-fit";
import { photoUrl, Thumbnail } from "./review";

type Photo = Pick<OrderItemFilePayload, "name" | "metadata" | "crop">;
type FramingProps = {
  file: Photo;
  size: number[];
  src: string;
};

export function PrintPreview({
  file,
  size,
  src,
  position,
}: FramingProps & { position: string }) {
  const t = useTranslations("Correction");
  const [unavailable, setUnavailable] = useState(false);
  return (
    <FramingDialog src={src} size={size} file={file}>
      <button
        type="button"
        className="relative h-24 w-28 max-w-[42%] shrink-0 rounded-2 bg-gray-2 hover:ring-2 hover:ring-blue-8"
        aria-label={t("open") + " · " + position + " · " + file.name}
      >
        {!unavailable && (
          <Image
            unoptimized
            src={src + "&preview=1"}
            width={120}
            height={96}
            alt=""
            className="size-full rounded-2 object-contain"
            onError={() => setUnavailable(true)}
          />
        )}
        <span className="absolute bottom-1 right-1 rounded-full bg-panel-solid p-1 text-blue-11">
          <MagnifyingGlassPlusIcon className="size-4" />
        </span>
      </button>
    </FramingDialog>
  );
}

export default function Preview({
  orderId,
  file,
  size,
  approve,
}: {
  orderId: string;
  file: OrderItemFilePayload;
  size: number[];
  approve?: () => void;
}) {
  const t = useTranslations("Correction");
  return (
    <FramingDialog
      src={photoUrl(orderId, file, true)}
      file={file}
      size={size}
      approve={approve}
    >
      <button
        type="button"
        className="flex items-center gap-4 text-left text-gray-12 font-medium"
      >
        <Thumbnail file={file} orderId={orderId} fallback={!!approve} />
        <span className="break-all">
          {file.name}
          <br />
          <span className="text-sm text-blue-11 underline underline-offset-2">
            {t("open")}
          </span>
        </span>
      </button>
    </FramingDialog>
  );
}

function FramingDialog({
  file,
  size,
  src,
  approve,
  children,
}: FramingProps & { approve?: () => void; children: ReactElement }) {
  const locale = useLocale();
  const format = useFormatter();
  const t = useTranslations("Correction");
  const order = useTranslations("Order");
  const check = useTranslations("PhotoCheck");
  const [dimensions, setDimensions] = useState<{
    width: number;
    height: number;
  }>();
  const [failed, setFailed] = useState(false);
  const metadata = dimensions ?? file.metadata;
  const fit = photoFit(metadata, size);
  const trim = fit?.trimX || fit?.trimY;
  return (
    <Dialog.Root
      onOpenChange={(open) => {
        if (!open) {
          setFailed(false);
          setDimensions(undefined);
        }
      }}
    >
      <Dialog.Trigger>{children}</Dialog.Trigger>
      <Dialog.Content maxWidth="620px">
        <Dialog.Title className="break-all">{file.name}</Dialog.Title>
        <Dialog.Description size="2">{size.join(" × ")} mm</Dialog.Description>
        {failed ? (
          <p>{check("noPreview")}</p>
        ) : (
          <div className="relative my-3 mx-auto w-fit max-w-full overflow-hidden">
            <Image
              unoptimized
              src={src}
              alt={file.name}
              width={fit?.width ?? 600}
              height={fit?.height ?? 400}
              className="block h-auto w-auto max-w-full max-h-[50vh]"
              onError={() => setFailed(true)}
              onLoad={({ currentTarget }) =>
                setDimensions({
                  width: currentTarget.naturalWidth,
                  height: currentTarget.naturalHeight,
                })
              }
            />
            {fit && !!trim && (
              <div
                aria-hidden
                className="absolute border-2 border-white pointer-events-none"
                style={{
                  inset: cropArea(fit, file.crop).inset,
                  boxShadow: "0 0 0 100vmax rgb(0 0 0 / 60%)",
                }}
              />
            )}
          </div>
        )}
        {fit && !!trim && !failed && (
          <p className="text-sm">
            {printCrop({ crop: file.crop, metadata }, size, locale) ??
              check(fit.trimX ? "sides" : "ends", {
                size: format.number(toCm(trim, fit)),
              })}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2 flex-wrap">
          <Dialog.Close>
            <Button size="3" variant="soft">
              {order("close")}
            </Button>
          </Dialog.Close>
          {approve && !failed && dimensions && (
            <Dialog.Close>
              <Button size="3" onClick={approve}>
                {t("confirm")}
              </Button>
            </Dialog.Close>
          )}
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}

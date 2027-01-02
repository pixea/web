"use client";

import Image from "next/image";
import { useState } from "react";
import { Button, Dialog } from "@radix-ui/themes";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { OrderItemFilePayload } from "@/db/validation";
import { photoFit, cropArea, printCrop, toCm } from "@/utils/photo-fit";
import { Thumbnail } from "./review";
import { photoUrl } from "@/shop/corrections/photo-url";

type Photo = Pick<OrderItemFilePayload, "name" | "metadata" | "crop">;
export type FramingProps = {
  file: Photo;
  size: number[];
  src: string;
};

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
    <Dialog.Root>
      <Dialog.Trigger>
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
      </Dialog.Trigger>
      <Dialog.Content maxWidth="620px">
        <Dialog.Title className="break-all">{file.name}</Dialog.Title>
        <Dialog.Description size="2">{size.join(" × ")} mm</Dialog.Description>
        <Framing
          src={photoUrl(orderId, file, true)}
          file={file}
          size={size}
          approve={approve}
        />
      </Dialog.Content>
    </Dialog.Root>
  );
}

export function Framing({
  file,
  size,
  src,
  approve,
  staff,
}: FramingProps & { approve?: () => void; staff?: boolean }) {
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
  const crop = printCrop({ crop: file.crop, metadata }, size, locale);
  return (
    <>
      <div
        className={
          staff
            ? "grid h-[min(74vw,52dvh)] place-items-center rounded-2 bg-gray-2 my-3"
            : undefined
        }
      >
        {failed ? (
          <p role="status">{check("noPreview")}</p>
        ) : (
          <div
            className={`relative mx-auto w-fit max-w-full overflow-hidden ${staff ? "" : "my-3"}`}
          >
            <Image
              unoptimized
              src={src}
              alt={file.name}
              width={fit?.width ?? 600}
              height={fit?.height ?? 400}
              className={`block h-auto w-auto max-w-full ${staff ? "max-h-[min(74vw,52dvh)]" : "max-h-[50vh]"}`}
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
      </div>
      {fit && !!trim && !failed && (
        <p className="text-sm">
          {staff && crop
            ? crop.split(" · ").map((label, index) => (
                <span key={label} className="block xs:inline">
                  {index > 0 && <span className="hidden xs:inline"> · </span>}
                  {label}
                </span>
              ))
            : (crop ??
              check(fit.trimX ? "sides" : "ends", {
                size: format.number(toCm(trim, fit)),
              }))}
        </p>
      )}
      {!staff && (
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
      )}
    </>
  );
}

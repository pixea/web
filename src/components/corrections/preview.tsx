import Image from "next/image";
import { useState } from "react";
import { Button, Dialog } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import type { OrderItemFilePayload } from "@/db/validation";
import { photoFit } from "@/utils/photo-fit";
import { photoUrl, Thumbnail } from "./review";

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
  const order = useTranslations("Order");
  const check = useTranslations("PhotoCheck");
  const [dimensions, setDimensions] = useState<{
    width: number;
    height: number;
  }>();
  const [failed, setFailed] = useState(false);
  const fit = photoFit(dimensions ?? file.metadata, size);
  const trim = fit?.trimX || fit?.trimY;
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
        {failed ? (
          <p>{check("noPreview")}</p>
        ) : (
          <div className="relative my-3 mx-auto w-fit max-w-full overflow-hidden">
            <Image
              unoptimized
              src={photoUrl(orderId, file, true)}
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
                  inset:
                    (100 * fit.trimY) / fit.height +
                    "% " +
                    (100 * fit.trimX) / fit.width +
                    "%",
                  boxShadow: "0 0 0 100vmax rgb(0 0 0 / 60%)",
                }}
              />
            )}
          </div>
        )}
        {fit && !!trim && !failed && (
          <p className="text-sm">
            {check(fit.trimX ? "sides" : "ends", { pixels: trim })}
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

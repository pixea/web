import { ArrowDownTrayIcon } from "@heroicons/react/24/solid";
import { Dialog } from "@radix-ui/themes";
import Image from "next/image";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import type { OrderItemFilePayload } from "@/db/validation";
import { formatFileSize, UNSUPPORTED_PREVIEW_EXTENSIONS } from "@/utils/file";
import { photoFit, type PhotoFit } from "@/utils/photo-fit";

/** Shows what will be cut off and whether the photo is sharp enough. */
export default function PhotoCheck({
  file,
  fit,
  dimensions,
  smaller,
  onKeep,
}: {
  file: OrderItemFilePayload;
  fit?: PhotoFit;
  dimensions?: number[];
  smaller?: string;
  onKeep: () => void;
}) {
  const t = useTranslations("Order");
  const check = useTranslations("PhotoCheck");
  const format = useFormatter();
  const [broken, setBroken] = useState(false);
  const [preview, setPreview] = useState(fit);
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const canOpen =
    file.hasThumbnail &&
    !broken &&
    !UNSUPPORTED_PREVIEW_EXTENSIONS.includes(extension);
  const download = "/api/s3/download?key=" + encodeURIComponent(file.s3Key);
  const warnings = [
    fit?.soft && check("soft"),
    (fit?.trimX || fit?.trimY) && check("crop"),
    dimensions && !fit && check("unknown"),
  ].filter(Boolean);
  const trim = preview && (preview.trimX || preview.trimY);

  return (
    <Dialog.Root>
      <Dialog.Trigger>
        <button
          type="button"
          className="text-link -my-1.5 self-start text-left text-sm"
        >
          <span>
            {t("open")}
            <span className="sr-only"> {file.name}</span>
            {warnings.length > 0 && (
              <span className={fit?.soft ? "text-[var(--danger)]" : undefined}>
                {" · " + warnings.join(" · ")}
              </span>
            )}
          </span>
        </button>
      </Dialog.Trigger>

      <Dialog.Content maxWidth="680px">
        <div className="flex flex-col items-start gap-3">
          <Dialog.Title mb="0" className="break-all">
            {file.name}
          </Dialog.Title>
          <Dialog.Description className="text-sm text-[var(--muted)]">
            {formatFileSize(file.size)}
          </Dialog.Description>
          {canOpen ? (
            <div className="relative max-w-full self-center overflow-hidden">
              <Image
                unoptimized
                src={download}
                alt={file.name}
                width={Number(file.metadata?.width) || 256}
                height={Number(file.metadata?.height) || 256}
                className="block h-auto max-h-[50vh] w-auto max-w-full"
                onLoad={({ currentTarget: img }) => {
                  if (dimensions)
                    setPreview(
                      photoFit(
                        { width: img.naturalWidth, height: img.naturalHeight },
                        dimensions,
                      ),
                    );
                }}
                onError={() => setBroken(true)}
              />
              {preview && !!trim && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute border-2 border-white"
                  style={{
                    inset: `${(100 * preview.trimY) / preview.height}% ${(100 * preview.trimX) / preview.width}%`,
                    boxShadow: "0 0 0 100vmax rgb(0 0 0 / 60%)",
                  }}
                />
              )}
            </div>
          ) : (
            <p className="text-[var(--muted)]">{check("noPreview")}</p>
          )}
          {!!trim && preview && (
            <p>
              {check(preview.trimX ? "sides" : "ends", {
                size: format.number((trim / preview.ppi) * 2.54, {
                  maximumFractionDigits: 1,
                }),
              })}
            </p>
          )}
          {fit?.soft && (
            <div className="flex flex-col items-start gap-2">
              <p className="font-medium">
                {smaller
                  ? check("smaller", { size: smaller })
                  : check("replace")}
              </p>
              <Dialog.Close>
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={onKeep}
                >
                  {check("keep")}
                </button>
              </Dialog.Close>
            </div>
          )}
          <div className="mt-2 flex w-full flex-wrap items-center justify-between gap-3">
            <a
              href={download}
              download={file.name}
              className="text-link gap-1.5"
            >
              <ArrowDownTrayIcon aria-hidden className="size-4" />
              {t("download")}
            </a>
            <Dialog.Close>
              <button type="button" className="btn btn-main">
                {t("close")}
              </button>
            </Dialog.Close>
          </div>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}

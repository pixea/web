import {
  ArrowDownTrayIcon,
  ExclamationTriangleIcon,
  ScissorsIcon,
} from "@heroicons/react/24/solid";
import { Dialog } from "@radix-ui/themes";
import Image from "next/image";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import type { OrderItemFilePayload } from "@/db/validation";
import { formatFileSize, UNSUPPORTED_PREVIEW_EXTENSIONS } from "@/utils/file";
import { CropEditor } from "./crop";
import {
  photoFit,
  cropArea,
  toCm,
  type Crop,
  type PhotoFit,
} from "@/utils/photo-fit";

/** Shows what will be cut off and whether the photo is sharp enough. */
export default function PhotoCheck({
  picture,
  file,
  fit,
  dimensions,
  smaller,
  onKeep,
  onCrop,
}: {
  picture: React.ReactNode;
  file: OrderItemFilePayload;
  fit?: PhotoFit;
  dimensions?: number[];
  smaller?: React.ReactNode;
  onKeep: () => void;
  onCrop: (position: Crop) => Promise<boolean>;
}) {
  const t = useTranslations("Order");
  const check = useTranslations("PhotoCheck");
  const format = useFormatter();
  const [editing, setEditing] = useState(false);
  const [broken, setBroken] = useState(false);
  const [preview, setPreview] = useState(fit);
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const canOpen =
    file.hasThumbnail &&
    !broken &&
    !UNSUPPORTED_PREVIEW_EXTENSIONS.includes(extension);
  const download = "/api/s3/download?key=" + encodeURIComponent(file.s3Key);
  const cut = !!(fit?.trimX || fit?.trimY);
  const labels = [
    fit?.soft && { Icon: ExclamationTriangleIcon, text: check("soft") },
    cut && {
      Icon: ScissorsIcon,
      text: check(canOpen ? "editCrop" : "crop"),
    },
  ].filter((label) => !!label);
  const area = preview && cropArea(preview, file.crop);
  const trim = preview && (preview.trimX || preview.trimY);
  const cm = (pixels: number) => format.number(toCm(pixels, preview));

  return (
    <Dialog.Root
      onOpenChange={(open) => {
        if (!open) setEditing(false);
      }}
    >
      <Dialog.Trigger>
        <button type="button" className="block w-full rounded-[0.875rem]">
          <span className="sr-only">{t("open") + " " + file.name}</span>
          {picture}
          {labels.length > 0 && (
            <span className="absolute inset-x-1.5 bottom-1.5 grid gap-0.5 rounded-lg bg-[var(--photo-label)] px-2 py-1 text-left text-xs font-semibold leading-snug text-white">
              {labels.map(({ Icon, text }) => (
                <span key={text} className="flex items-center gap-1.5">
                  <Icon aria-hidden className="size-3.5 shrink-0" />
                  <span className="sr-only"> · </span>
                  {text}
                </span>
              ))}
            </span>
          )}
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
          {editing && preview && canOpen ? (
            <CropEditor
              fit={preview}
              src={download}
              name={file.name}
              initial={file.crop}
              onSave={onCrop}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <>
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
                            {
                              width: img.naturalWidth,
                              height: img.naturalHeight,
                            },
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
                        inset: area?.inset,
                        boxShadow: "0 0 0 100vmax rgb(0 0 0 / 60%)",
                      }}
                    />
                  )}
                </div>
              ) : (
                <p className="text-[var(--muted)]">{check("noPreview")}</p>
              )}
              {!!trim && preview && area && (
                <div className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <p className="text-sm text-[var(--muted)]">
                    {file.crop
                      ? check(preview.trimX ? "leftRight" : "topBottom", {
                          start: cm(preview.trimX ? area.left : area.top),
                          end: cm(preview.trimX ? area.right : area.bottom),
                        })
                      : check(preview.trimX ? "sides" : "ends", {
                          size: cm(trim),
                        })}
                  </p>
                  {canOpen && fit && (
                    <button
                      className="text-link"
                      type="button"
                      onClick={() => setEditing(true)}
                    >
                      {check("editCrop")}
                    </button>
                  )}
                </div>
              )}
              {fit?.soft && (
                <div className="flex w-full flex-col items-start gap-2">
                  {smaller ?? <p>{check("replace")}</p>}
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
                  <button
                    type="button"
                    className={fit?.soft ? "text-link" : "btn btn-main"}
                  >
                    {t("close")}
                  </button>
                </Dialog.Close>
              </div>
            </>
          )}
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}

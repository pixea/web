import { useState } from "react";
import Image from "next/image";
import { ArrowDownTrayIcon, XMarkIcon } from "@heroicons/react/24/solid";
import {
  Button,
  Dialog,
  Flex,
  IconButton,
  Text,
  Tooltip,
} from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import type { OrderItemFilePayload } from "@/db/validation";
import { formatFileSize, UNSUPPORTED_PREVIEW_EXTENSIONS } from "@/utils/file";
import { photoFit, type PhotoFit } from "@/utils/photo-fit";

interface Props {
  file: OrderItemFilePayload;
  fit?: PhotoFit;
  dimensions?: number[];
  smaller?: string;
  onKeep: () => void;
  onRemove: () => void;
}

export default function FileItem({
  file,
  fit,
  dimensions,
  smaller,
  onKeep,
  onRemove,
}: Props) {
  const t = useTranslations("Order");
  const check = useTranslations("PhotoCheck");
  const [broken, setBroken] = useState(false);
  const [preview, setPreview] = useState(fit);
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const available = file.hasThumbnail && !broken;
  const canOpen =
    available && !UNSUPPORTED_PREVIEW_EXTENSIONS.includes(extension);
  const download = "/api/s3/download?key=" + encodeURIComponent(file.s3Key);
  const cropped = !!(fit?.trimX || fit?.trimY);
  const trim = preview && (preview.trimX || preview.trimY);

  return (
    <Dialog.Root>
      <Flex
        direction="column"
        className="relative flex-1 min-w-0 rounded-3 ring-1 ring-gray-6"
      >
        <Dialog.Trigger>
          <button
            type="button"
            aria-label={t("open") + " " + file.name}
            className="relative overflow-hidden h-32 rounded-t-3 bg-gray-3 hover:opacity-90"
          >
            {available ? (
              <Image
                unoptimized
                src={`/api/s3/thumbnail/${file.s3Key}`}
                width={256}
                height={256}
                alt=""
                className="object-cover size-full"
                onError={() => setBroken(true)}
              />
            ) : (
              <Text size="2" color="gray">
                {check("noPreview")}
              </Text>
            )}
          </button>
        </Dialog.Trigger>
        <Tooltip content={t("remove")}>
          <IconButton
            aria-label={t("remove") + " " + file.name}
            onClick={onRemove}
            className="absolute top-0 right-0 ring-1 ring-gray-6 bg-panel-solid text-gray-11 rounded-tl-none rounded-br-none hover:bg-red-9 hover:text-white hover:ring-red-6 m-0"
          >
            <XMarkIcon className="size-5" />
          </IconButton>
        </Tooltip>
        <Tooltip content={file.name}>
          <Text size="2" className="truncate py-1 px-2">
            {file.name}
          </Text>
        </Tooltip>
        {dimensions && !fit && (
          <Text color="gray" size="1" mx="2" mb="2">
            {check("unknown")}
          </Text>
        )}
        {(fit?.soft || cropped) && (
          <Dialog.Trigger>
            <button
              type="button"
              className="text-left text-xs leading-5 underline text-amber-11 mx-2 mb-2"
            >
              {[fit?.soft && check("soft"), cropped && check("crop")]
                .filter(Boolean)
                .join(" · ")}
            </button>
          </Dialog.Trigger>
        )}
      </Flex>

      <Dialog.Content maxWidth="680px">
        <Flex direction="column" gap="3" align="start">
          <Dialog.Title mb="0" className="break-all">
            {file.name}
          </Dialog.Title>
          {canOpen ? (
            <div className="relative self-center overflow-hidden max-w-full">
              <Image
                unoptimized
                src={download}
                alt={file.name}
                width={Number(file.metadata?.width) || 256}
                height={Number(file.metadata?.height) || 256}
                className="block h-auto w-auto max-w-full max-h-[50vh]"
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
                  className="absolute pointer-events-none border-2 border-white"
                  style={{
                    inset: `${(100 * preview.trimY) / preview.height}% ${(100 * preview.trimX) / preview.width}%`,
                    boxShadow: "0 0 0 100vmax rgb(0 0 0 / 60%)",
                  }}
                />
              )}
            </div>
          ) : (
            <Text color="gray">{check("noPreview")}</Text>
          )}
          <Dialog.Description size="2" color="gray" mb="0">
            {formatFileSize(file.size)}
            {preview &&
              ` · ${preview.width} × ${preview.height} px · ${preview.ppi} PPI`}
          </Dialog.Description>
          {!!trim && preview && (
            <Text size="2">
              {check(preview.trimX ? "sides" : "ends", { pixels: trim })}
            </Text>
          )}
          {fit?.soft && (
            <Flex direction="column" gap="2">
              <Text size="2">
                {smaller
                  ? check("smaller", { size: smaller })
                  : check("replace")}
              </Text>
              <Dialog.Close>
                <Button variant="soft" onClick={onKeep}>
                  {check("keep")}
                </Button>
              </Dialog.Close>
            </Flex>
          )}
          <Flex
            gap="3"
            wrap="wrap"
            align="center"
            width="100%"
            justify="between"
            mt="2"
          >
            <Button asChild color="gray" variant="soft">
              <a href={download} download={file.name}>
                <ArrowDownTrayIcon className="size-4" />
                {t("download")}
              </a>
            </Button>
            <Dialog.Close>
              <Button>{t("close")}</Button>
            </Dialog.Close>
          </Flex>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  );
}

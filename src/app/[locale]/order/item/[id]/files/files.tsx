"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  useTransition,
} from "react";
import { Button, Flex, Grid, Text } from "@radix-ui/themes";
import Uppy from "@uppy/core";
import { useUppyState } from "@uppy/react";
import AwsS3, { type AwsBody } from "@uppy/aws-s3";
import { useLocale } from "next-intl";
import type { Locale as UppyLocale } from "@uppy/utils/lib/Translator";

import {
  formatFileSize,
  MAX_FILE_SIZE,
  MAX_UNAUTHENTICATED_FILE_SIZE,
  SUPPORTED_FILE_TYPES,
} from "@/utils/file";

import Slovak from "@uppy/locales/lib/sk_SK";
import { Locales } from "@/i18n/locales";
import { s3PluginOptions } from "./s3";

import type { Choices, OrderItemFilePayload } from "@/db/validation";
import { useRouter } from "@/i18n/routing";

import { retryAttachment } from "@/shop/upload-retry";
import { addFileToCartItemAction } from "@/hooks/useCart/actions";
import { labels } from "@/shop/labels";
import Quantity from "../quantity";
import FileItem from "./fileItem";
import { PlusIcon } from "@heroicons/react/24/outline";
import { cn } from "@/lib/utils";

const uppyLocales: Record<Locales, UppyLocale | undefined> = {
  en: undefined,
  sk: Slovak,
};

interface Props {
  itemId?: string;
  item?: Choices;
  productId: string;
  signedIn: boolean;
  busy?: boolean;
  gallery?: boolean;
  onPartial?: (failures: string[]) => void;
  setUploading?: (v: boolean) => void;
  remove?: (id: string) => void;
  setCopies?: (n: number, id: string) => void;
}

export default function Files({
  itemId,
  item,
  productId,
  signedIn,
  busy,
  gallery,
  setUploading,
  onPartial,
  remove,
  setCopies,
}: Props) {
  const locale = useLocale() as Locales;
  const shop = labels[locale];
  const router = useRouter();

  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<string[]>([]);
  const [expanded, showAll] = useState(false);
  const photos = item?.files.items ?? [];
  const [isDragging, setIsDragging] = useState(false);
  const [uppy] = useState(() =>
    new Uppy<{ fileId: string }, AwsBody>({
      restrictions: {
        allowedFileTypes: SUPPORTED_FILE_TYPES,
        maxFileSize: signedIn ? MAX_FILE_SIZE : MAX_UNAUTHENTICATED_FILE_SIZE,
      },
      locale: uppyLocales[locale],
    }).use(AwsS3, s3PluginOptions),
  );
  useEffect(() => () => uppy.cancelAll(), [uppy]);
  const uploadingFiles = useUppyState(uppy, (state) => state.files);

  const addFiles = useCallback(
    (files: File[]) => {
      if (pending || busy || !files.length) return;
      const line = itemId ?? crypto.randomUUID();
      const failed: string[] = [];
      setErrors([]);
      setUploading?.(true);
      start(async () => {
        let saved = 0;
        try {
          for (const file of files) {
            try {
              uppy.addFile({
                name: file.name,
                type: file.type,
                data: file,
                meta: { fileId: crypto.randomUUID() },
              });
            } catch {
              failed.push(file.name);
            }
          }
          if (uppy.getFiles().length) {
            const result = await uppy.upload();
            if (result?.failed?.length) await uppy.retryAll();
            // Keep the order the user picked, even if a smaller photo finishes first.
            for (const file of uppy.getFiles()) {
              try {
                if (file.error || !file.progress.uploadComplete)
                  throw new Error("Incomplete upload");
                const response = file.response;
                const key =
                  response?.body?.key ||
                  new URL(
                    response?.uploadURL ?? "",
                    location.origin,
                  ).searchParams.get("key");
                if (typeof key !== "string" || !key)
                  throw new Error("Missing upload key");
                await retryAttachment(() =>
                  addFileToCartItemAction(
                    line,
                    productId,
                    {
                      id: file.meta.fileId,
                      s3Key: key,
                      name: file.name!,
                      size: file.size!,
                      hasThumbnail: false,
                      pieces: item?.files.pieces ?? 1,
                    },
                    item
                      ? { size: item.size, configuration: item.configuration }
                      : undefined,
                  ),
                );
                saved++;
              } catch {
                failed.push(file.name!);
              }
            }
          }
        } catch {
          failed.push(...files.map((f) => f.name));
        } finally {
          uppy.cancelAll();
          setErrors(failed);
          setUploading?.(false);
          if (saved) {
            if (failed.length) onPartial?.(failed);
            if (!itemId && !failed.length)
              router.push({
                pathname: "/order/item/[id]",
                params: { id: line },
              });
            else router.refresh();
          }
        }
      });
    },
    [
      pending,
      busy,
      itemId,
      item,
      productId,
      setUploading,
      onPartial,
      uppy,
      router,
    ],
  );

  // The dynamically loaded drop zone must accept a drop on its first visible frame.
  useLayoutEffect(() => {
    if (gallery) return;
    let dragCount = 0;
    const onDragEnterLeave = (e: DragEvent) => {
      e.preventDefault();
      dragCount += e.type === "dragenter" ? 1 : -1;
      if (dragCount === 1) {
        setIsDragging(true);
      } else if (dragCount === 0) {
        setIsDragging(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      e.preventDefault();

      setIsDragging(false);
      dragCount = 0;

      if (!e.dataTransfer) return;

      let files: File[] = [];
      if (e.dataTransfer.items) {
        // Use DataTransferItemList interface to access the file(s)
        files = [...e.dataTransfer.items]
          .map((item) =>
            // If dropped items aren't files, ignore them
            item.kind === "file" ? item.getAsFile() : undefined,
          )
          .filter((item) => !!item);
      } else {
        // Use DataTransfer interface to access the file(s)
        files = [...e.dataTransfer.files];
      }

      addFiles(files);
    };

    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };

    document.addEventListener("dragover", onDragOver);
    document.addEventListener("dragenter", onDragEnterLeave);
    document.addEventListener("dragleave", onDragEnterLeave);
    document.addEventListener("drop", onDrop);

    return () => {
      document.removeEventListener("dragover", onDragOver);
      document.removeEventListener("dragenter", onDragEnterLeave);
      document.removeEventListener("dragleave", onDragEnterLeave);
      document.removeEventListener("drop", onDrop);
    };
  }, [addFiles, gallery]);

  const onFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event?.target?.files?.length) return;

    const files = Array.from(event.target.files);

    addFiles(files);

    event.target.value = "";
  };

  const dropZoneClasses = cn(
    "flex items-center justify-center border border-dashed border-gray-8 p-6 rounded-3 cursor-pointer focus-within:ring-2 focus-within:ring-blue-8",
    {
      "text-gray-11 hover:bg-gray-3": !isDragging,
      "text-blue-11 bg-blue-3": isDragging,
    },
  );

  return (
    <Flex direction="column" gap="4">
      {!gallery && (
        <Text
          className={cn(
            dropZoneClasses,
            item?.files.items.length ? "py-3 px-4" : "py-9",
          )}
          as="label"
        >
          {item?.files.items.length ? (
            <Flex align="center" gap="2">
              <PlusIcon className="size-5" />
              {shop.adding}
            </Flex>
          ) : (
            <Flex
              direction="column"
              align="center"
              gap="3"
              className="text-center"
            >
              <PlusIcon className="size-9 text-blue-10" />
              <span className="bg-blue-9 text-white rounded-3 py-3 px-6 font-semibold">
                {shop.upload}
              </span>
              <Text size="2" color="gray" className="hidden sm:inline">
                {shop.drag}
              </Text>
              <Text size="1" color="gray">
                {!signedIn && shop.guest + " · "}
                {formatFileSize(
                  signedIn ? MAX_FILE_SIZE : MAX_UNAUTHENTICATED_FILE_SIZE,
                )}{" "}
                {shop.perFile}
              </Text>
            </Flex>
          )}
          <input
            type="file"
            multiple
            accept={SUPPORTED_FILE_TYPES.join(",")}
            onChange={onFileInputChange}
            aria-label={shop.upload}
            disabled={pending || busy}
            className="sr-only"
          />
        </Text>
      )}
      {errors.length > 0 && (
        <Text color="red" role="alert" className="break-all">
          {shop.failed} · {errors.join(", ")}
        </Text>
      )}
      <Grid
        data-testid="photo-grid"
        columns={{
          initial: "2",
          xs: "3",
          sm: "5",
          md: "3",
          lg: "4",
        }}
        gap="4"
        width="full"
      >
        {(expanded ? photos : photos.slice(0, 4)).map(
          (file: OrderItemFilePayload, index) => {
            const url = "/api/photos/" + file.id + "?line=" + itemId;
            const meta = file.metadata;
            return (
              <div
                key={file.id}
                className={cn(
                  "min-w-0",
                  !expanded && index >= 2 && "max-xs:hidden",
                )}
              >
                <FileItem
                  fullName={file.name}
                  size={file.size}
                  url={url}
                  width={
                    typeof meta?.width === "number" ? meta.width : undefined
                  }
                  height={
                    typeof meta?.height === "number" ? meta.height : undefined
                  }
                  isUploading={false}
                  hasThumbnail={file.hasThumbnail}
                  onRemoveFile={busy ? undefined : () => remove?.(file.id)}
                >
                  {setCopies && (
                    <Flex asChild p="2" pt="1">
                      <fieldset disabled={busy} className="min-w-0">
                        <Quantity
                          compact
                          value={file.pieces ?? 1}
                          title={shop.copies + " · " + file.name}
                          change={(n) => setCopies(n, file.id)}
                        />
                      </fieldset>
                    </Flex>
                  )}
                </FileItem>
              </div>
            );
          },
        )}
        {Object.values(uploadingFiles).map((file) => (
          <FileItem
            key={file.id}
            fullName={file.name!}
            size={file.size ?? undefined}
            isUploading
            hasThumbnail={false}
            progressPercentage={file.progress.percentage}
            progressBytes={file.progress.bytesUploaded || 0}
            onRemoveFile={
              file.progress.uploadComplete
                ? undefined
                : () => uppy.removeFile(file.id)
            }
          />
        ))}
      </Grid>
      {photos.length > 2 && (
        <Button
          variant="soft"
          color="gray"
          type="button"
          className={photos.length <= 4 ? "xs:hidden" : undefined}
          aria-expanded={expanded}
          onClick={() => showAll(!expanded)}
        >
          {expanded
            ? shop.collapse
            : shop.allPhotos + " (" + photos.length + ")"}
        </Button>
      )}
    </Flex>
  );
}

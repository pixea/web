import { useState } from "react";
import { Button, Flex, Grid, Progress, Text } from "@radix-ui/themes";
import Uppy, { type Meta } from "@uppy/core";
import { useUppyState, useUppyEvent } from "@uppy/react";
import AwsS3, { type AwsBody } from "@uppy/aws-s3";
import { useLocale, useTranslations } from "next-intl";
import { PlusIcon } from "@heroicons/react/24/outline";
import Slovak from "@uppy/locales/lib/sk_SK";

import {
  formatFileSize,
  MAX_FILE_SIZE,
  MAX_UNAUTHENTICATED_FILE_SIZE,
  SUPPORTED_FILE_TYPES,
} from "@/utils/file";
import {
  addFileToCartItemAction,
  removeFileFromCartItemAction,
  savePiecesAction,
  stageUploadsAction,
} from "@/hooks/useCart/actions";
import type { EditorView } from "@/hooks/useCart/editor";
import type { OrderItemFilePayload } from "@/db/validation";
import { retry, s3PluginOptions } from "./s3";
import FileItem from "./fileItem";
import Quantity from "../quantity";

interface Props {
  item: EditorView["item"];
  perPhoto: boolean;
  limit?: number;
  isAuthenticated: boolean;
  save: (change: Promise<EditorView>) => Promise<boolean>;
}

type Failure = "format" | "size" | "limit" | "transfer" | "attach";

export default function Files({
  item,
  perPhoto,
  limit,
  isAuthenticated,
  save,
}: Props) {
  const t = useTranslations("OrderItem");
  const order = useTranslations("Order");
  const locale = useLocale();
  const maxSize = isAuthenticated
    ? MAX_FILE_SIZE
    : MAX_UNAUTHENTICATED_FILE_SIZE;
  const { id, productId, files, pendingUploads } = item;
  const [dragging, setDragging] = useState(false);
  const [errors, setErrors] = useState<Record<string, Failure | undefined>>({});
  const [uppy] = useState(() =>
    new Uppy<Meta, AwsBody>({
      id,
      autoProceed: true,
      locale: locale === "sk" ? Slovak : undefined,
      onBeforeFileAdded: (file) => ({ ...file, id: String(file.meta.fileId) }),
    }).use(AwsS3, s3PluginOptions),
  );
  const uploads = useUppyState(uppy, (state) => state.files);

  function fail(fileId: string, reason?: Failure) {
    setErrors((previous) => ({ ...previous, [fileId]: reason }));
  }

  async function attach(file: OrderItemFilePayload) {
    fail(file.id);
    const ok = await save(
      retry(() => addFileToCartItemAction(id, productId, file)),
    );
    if (ok) uppy.removeFile(file.id);
    else fail(file.id, "attach");
  }

  useUppyEvent(uppy, "upload-success", (file, response) => {
    if (!file) return;
    const s3Key =
      response.body?.key ||
      new URL(
        response.uploadURL ?? "",
        window.location.origin,
      ).searchParams.get("key");
    if (!s3Key) return fail(file.id, "transfer");
    const photo = {
      id: file.id,
      name: file.name!,
      size: file.size!,
      s3Key,
      hasThumbnail: false,
    };
    uppy.setFileMeta(file.id, { photo });
    void attach(photo);
  });

  useUppyEvent(uppy, "upload-error", (file) => {
    if (file) fail(file.id, "transfer");
  });

  async function addFiles(selected: File[]) {
    if (!selected.length) return;
    const pending = selected.map(({ name }) => ({
      id: crypto.randomUUID(),
      name,
    }));
    if (!(await save(retry(() => stageUploadsAction(id, productId, pending)))))
      return;
    let count = files.items.length;
    selected.forEach((file, index) => {
      const fileId = pending[index].id;
      if (!file.size || file.size > maxSize) return fail(fileId, "size");
      if (
        !file.type.startsWith("image/") &&
        !SUPPORTED_FILE_TYPES.some(
          (format) =>
            format.startsWith(".") && file.name.toLowerCase().endsWith(format),
        )
      )
        return fail(fileId, "format");
      if (limit && ++count > limit) return fail(fileId, "limit");
      try {
        uppy.addFile({
          name: file.name,
          type: file.type,
          data: file,
          meta: { fileId },
        });
      } catch {
        fail(fileId, "format");
      }
    });
  }

  async function remove(fileId?: string) {
    if (!fileId) return;
    if (uploads[fileId]) uppy.removeFile(fileId);
    await save(removeFileFromCartItemAction(id, productId, fileId));
  }

  return (
    <Flex direction="column" gap="4">
      <label
        className={`flex flex-col items-center gap-2 rounded-3 cursor-pointer text-center border border-dashed py-7 px-3 focus-within:ring-2 focus-within:ring-blue-9 ${dragging ? "border-blue-9 bg-blue-3" : "border-gray-8 hover:bg-gray-2"}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void addFiles(Array.from(event.dataTransfer.files));
        }}
      >
        <PlusIcon className="size-7 text-blue-11" />
        <Text weight="medium" color="blue">
          {t("upload")}
        </Text>
        <Text color="gray" size="2">
          {t("maxFileSize")} {formatFileSize(maxSize)}
        </Text>
        <input
          type="file"
          multiple
          accept={SUPPORTED_FILE_TYPES.join(",")}
          className="sr-only"
          aria-label={t("upload")}
          onChange={(event) => {
            void addFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </label>
      {pendingUploads.map((pending) => {
        const file = uploads[pending.id];
        const error = errors[pending.id] ?? (!file ? "interrupted" : undefined);
        return (
          <Flex key={pending.id} direction="column" gap="2">
            <Text className="break-all" weight="medium">
              {pending.name}
            </Text>
            {error ? (
              <Flex gap="3" wrap="wrap" align="center">
                <Text role="alert" size="2" color="red">
                  {t(`uploadErrors.${error}`)}
                </Text>
                {(error === "transfer" || error === "attach") && file && (
                  <Button
                    variant="soft"
                    onClick={() => {
                      if (error === "attach")
                        return void attach(
                          file.meta.photo as OrderItemFilePayload,
                        );
                      fail(file.id);
                      void uppy
                        .retryUpload(file.id)
                        .catch(() => fail(file.id, "transfer"));
                    }}
                  >
                    {t("retry")}
                  </Button>
                )}
                <Button
                  color="gray"
                  variant="ghost"
                  onClick={() => remove(pending.id)}
                >
                  {order("remove")}
                </Button>
              </Flex>
            ) : (
              <Progress
                value={file.progress.percentage}
                aria-label={pending.name}
              />
            )}
          </Flex>
        );
      })}
      <Grid
        columns={{ initial: "2", xs: "3", sm: "4", md: "3", lg: "4" }}
        gap="3"
      >
        {files.items.map((file) => {
          const label = t("copies", { name: file.name });
          return (
            <Flex
              key={file.id}
              direction="column"
              gap="2"
              align="stretch"
              className="min-w-0"
            >
              <FileItem
                id={file.id}
                fullName={file.name}
                size={file.size}
                s3Key={file.s3Key}
                width={file.metadata?.width as number}
                height={file.metadata?.height as number}
                hasThumbnail={file.hasThumbnail}
                isUploading={false}
                onRemoveFile={remove}
              />
              {!file.hasThumbnail && (
                <Text color="gray" size="1">
                  {t("noPreview")}
                </Text>
              )}
              {perPhoto && (
                <Quantity
                  label={label}
                  value={file.pieces ?? files.pieces ?? 1}
                  onChange={(count) =>
                    save(savePiecesAction(id, productId, count, file.id))
                  }
                />
              )}
            </Flex>
          );
        })}
      </Grid>
    </Flex>
  );
}

import { useState } from "react";
import { Button, Flex, Grid, Progress, Text } from "@radix-ui/themes";
import Uppy, { type Meta } from "@uppy/core";
import { useUppyState, useUppyEvent } from "@uppy/react";
import AwsS3, { type AwsBody } from "@uppy/aws-s3";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { PlusIcon } from "@heroicons/react/24/outline";
import Slovak from "@uppy/locales/lib/sk_SK";

import {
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
import { retry } from "@/utils/retry";
import { s3PluginOptions } from "./s3";
import FileItem from "./fileItem";
import Quantity from "../quantity";
import Phone from "./phone";
import Example from "./example";
import { photoFit } from "@/utils/photo-fit";

interface Props {
  children?: React.ReactNode;
  view: EditorView;
  sync: (update: EditorView) => void;
  perPhoto: boolean;
  limit?: number;
  sizes: { dimensions: number[] }[];
  isAuthenticated: boolean;
  save: (change: Promise<EditorView>) => Promise<boolean>;
}

type Failure = "format" | "size" | "limit" | "transfer" | "attach";

export default function Files({
  children,
  view,
  sync,
  perPhoto,
  limit,
  sizes,
  isAuthenticated,
  save,
}: Props) {
  const { item } = view;
  const t = useTranslations("OrderItem");
  const order = useTranslations("Order");
  const check = useTranslations("PhotoCheck");
  const format = useFormatter();
  const [filter, setFilter] = useState<"soft" | "crop">();
  const preference = `print-size:${item.id}`;
  const [kept, setKept] = useState<string[]>(() => {
    try {
      return sessionStorage.getItem(preference)?.split("|") ?? [];
    } catch {
      return [];
    }
  });
  function keepSize(key: string) {
    const next = [...kept, key];
    setKept(next);
    try {
      sessionStorage.setItem(preference, next.join("|"));
    } catch {
      return;
    }
  }
  const locale = useLocale();
  const maxSize = isAuthenticated
    ? MAX_FILE_SIZE
    : MAX_UNAUTHENTICATED_FILE_SIZE;
  const { id, productId, files, pendingUploads } = item;
  const [example, setExample] = useState<{ id: string; photo: File }>();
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

  const dimensions = perPhoto ? item.size?.dimensions : undefined;
  const photos = files.items.map((file) => {
    const key = [file.id, productId, dimensions].join("-");
    const fit = dimensions && photoFit(file.metadata, dimensions);
    return {
      file,
      fit: fit && kept.includes(key) ? { ...fit, soft: false } : fit,
      key,
    };
  });
  const soft = photos.filter(({ fit }) => fit?.soft);
  const cropped = photos.filter(({ fit }) => fit?.trimX || fit?.trimY);
  const visible =
    filter === "soft" && soft.length
      ? soft
      : filter === "crop" && cropped.length
        ? cropped
        : photos;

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
        if (
          perPhoto &&
          index === 0 &&
          /^image\/(jpeg|png|webp)$/.test(file.type)
        )
          setExample({ id: fileId, photo: file });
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
    if (example?.id === fileId) setExample(undefined);
    if (uploads[fileId]) uppy.removeFile(fileId);
    await save(removeFileFromCartItemAction(id, productId, fileId));
  }

  return (
    <Flex direction="column" gap="4">
      <div
        className={`rounded-3 text-center border border-dashed py-7 px-3 focus-within:ring-2 focus-within:ring-blue-9 ${dragging ? "border-blue-9 bg-blue-3" : "border-gray-8 hover:bg-gray-2"}`}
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
        <label className="flex flex-col items-center gap-2 cursor-pointer">
          <PlusIcon className="size-7 text-blue-11" />
          <Text weight="medium" color="blue">
            {t("upload")}
          </Text>
          <Text color="gray" size="2">
            {t("maxFileSize")}{" "}
            {isAuthenticated
              ? `${maxSize / 1024 ** 3} GB`
              : `${maxSize / 1024 ** 2} MB`}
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
        <Phone view={view} sync={sync} />
      </div>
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
      {(example || children || soft.length > 0 || cropped.length > 0) && (
        <Flex gap="2" align="center" wrap="wrap">
          {children}
          {dimensions &&
            example &&
            photos.some(({ file }) => file.id === example.id) && (
              <Example photo={example.photo} dimensions={dimensions} />
            )}
          {soft.length > 0 && (
            <Button
              size="2"
              color="amber"
              variant={visible === soft ? "solid" : "soft"}
              aria-pressed={visible === soft}
              onClick={() => setFilter(visible === soft ? undefined : "soft")}
            >
              {check("softCount", { count: soft.length, total: photos.length })}
            </Button>
          )}
          {cropped.length > 0 && (
            <Button
              size="2"
              color="gray"
              variant={visible === cropped ? "solid" : "soft"}
              aria-pressed={visible === cropped}
              onClick={() =>
                setFilter(visible === cropped ? undefined : "crop")
              }
            >
              {check("cropCount", {
                count: cropped.length,
                total: photos.length,
              })}
            </Button>
          )}
          {visible !== photos && (
            <Button variant="ghost" mx="2" onClick={() => setFilter(undefined)}>
              {check("all")}
            </Button>
          )}
        </Flex>
      )}
      <Grid
        columns={{ initial: "2", xs: "3", sm: "4", md: "3", lg: "4" }}
        gap="3"
      >
        {visible.map(({ file, fit, key }) => {
          const smaller =
            fit?.soft &&
            sizes.find(
              ({ dimensions }) =>
                photoFit(file.metadata, dimensions)?.soft === false,
            );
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
                key={key}
                file={file}
                fit={fit}
                dimensions={dimensions}
                smaller={
                  smaller
                    ? smaller.dimensions
                        .map((n) => format.number(n / 10))
                        .join(" × ") + " cm"
                    : undefined
                }
                onKeep={() => keepSize(key)}
                onRemove={() => remove(file.id)}
              />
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

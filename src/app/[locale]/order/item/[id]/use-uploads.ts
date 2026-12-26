"use client";

import type { AwsBody } from "@uppy/aws-s3";
import type Uppy from "@uppy/core";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { OrderItemFilePayload } from "@/db/validation";
import {
  formatFileSize,
  MAX_FILE_SIZE,
  MAX_UNAUTHENTICATED_FILE_SIZE,
  SUPPORTED_FILE_TYPES,
  type UppyMetadata,
} from "@/utils/file";
import { s3PluginOptions } from "./s3";

type Uploader = Uppy<UppyMetadata, AwsBody>;
export type Upload = {
  id: string;
  name: string;
  /** The photo straight from the device, shown without waiting. */
  url?: string;
  progress: number;
};

const displayable = /^image\/(jpeg|png|webp|gif|avif|svg\+xml)$/;
const supported = ({ name, type }: File) =>
  type.startsWith("image/") ||
  SUPPORTED_FILE_TYPES.some((ending) => name.toLowerCase().endsWith(ending));

/** Uppy is only downloaded once someone adds a photo. */
async function createUploader(id: string) {
  const [{ default: Uppy }, { default: AwsS3 }] = await Promise.all([
    import("@uppy/core"),
    import("@uppy/aws-s3"),
  ]);
  return new Uppy<UppyMetadata, AwsBody>({
    id,
    autoProceed: true,
    // The same photo may be added twice.
    onBeforeFileAdded: () => true,
  }).use(AwsS3, s3PluginOptions);
}

export function useUploads({
  cartId,
  itemId,
  isAuthenticated,
  onUploaded,
}: {
  cartId: string;
  itemId: string;
  isAuthenticated: boolean;
  onUploaded: (file: OrderItemFilePayload) => Promise<void>;
}) {
  const t = useTranslations("Print");
  const limit = isAuthenticated ? MAX_FILE_SIZE : MAX_UNAUTHENTICATED_FILE_SIZE;
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const uploader = useRef<Promise<Uploader> | null>(null);
  const uploaderIds = useRef(new Map<string, string>());
  const removed = useRef(new Set<string>());
  const urls = useRef(new Map<string, string>());
  const save = useRef(onUploaded);
  useEffect(() => {
    save.current = onUploaded;
  });
  useEffect(() => {
    const current = urls.current;
    return () => current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const drop = (id: string) => {
    setUploads((list) => list.filter((upload) => upload.id !== id));
    const url = urls.current.get(id);
    if (url) URL.revokeObjectURL(url);
    urls.current.delete(id);
  };
  const fail = (id: string, name: string) => {
    drop(id);
    if (!removed.current.has(id)) setFailed((names) => [...names, name]);
  };
  const progress = (id: string, value: number) =>
    setUploads((list) =>
      list.map((upload) =>
        upload.id === id ? { ...upload, progress: value } : upload,
      ),
    );

  const start = () => {
    uploader.current ??= createUploader(itemId).then((uppy) => {
      uppy.on("upload-progress", (file, { bytesUploaded, bytesTotal }) => {
        // The last few percent are saving the photo to the order.
        if (file && bytesTotal)
          progress(
            file.meta.fileId,
            Math.min(95, Math.round((bytesUploaded / bytesTotal) * 100)),
          );
      });
      uppy.on("upload-error", (file) => {
        if (!file) return;
        fail(file.meta.fileId, file.name ?? "");
        uppy.removeFile(file.id);
      });
      uppy.on("upload-success", async (file, response) => {
        if (!file) return;
        const id = file.meta.fileId;
        try {
          const s3Key =
            (response.body?.key as string | undefined) ??
            new URL(
              response.uploadURL!,
              window.location.origin,
            ).searchParams.get("key");
          if (!s3Key) throw new Error("Missing uploaded photo key");
          if (removed.current.has(id)) return;
          await save.current({
            id,
            name: file.name!,
            size: file.size!,
            s3Key,
            pieces: 1,
            hasThumbnail: false,
          });
          progress(id, 100);
        } catch (error) {
          console.error(error);
          fail(id, file.name ?? "");
        }
      });
      return uppy;
    });
    // A lost connection shouldn't block the next attempt.
    uploader.current.catch(() => (uploader.current = null));
    return uploader.current;
  };

  const add = async (files: File[]) => {
    const refused = files.flatMap((file) =>
      !supported(file)
        ? [`${file.name} (${t("badType")})`]
        : file.size > limit
          ? [`${file.name} (${t("tooBig", { size: formatFileSize(limit) })})`]
          : [],
    );
    setFailed(refused);
    const accepted = files
      .filter((file) => supported(file) && file.size <= limit)
      .map((file) => {
        const id = crypto.randomUUID();
        const url = displayable.test(file.type)
          ? URL.createObjectURL(file)
          : undefined;
        if (url) urls.current.set(id, url);
        return { id, file, url };
      });
    if (!accepted.length) return;
    setUploads((list) => [
      ...list,
      ...accepted.map(({ id, file, url }) => ({
        id,
        name: file.name,
        url,
        progress: 0,
      })),
    ]);
    const uppy = await start().catch(() => null);
    for (const { id, file } of accepted) {
      if (removed.current.has(id)) continue;
      try {
        if (!uppy) throw new Error("Uploader unavailable");
        uploaderIds.current.set(
          id,
          uppy.addFile({
            source: "file input",
            name: file.name,
            type: file.type,
            data: file,
            meta: { cartId, itemId, fileId: id },
          }),
        );
      } catch (error) {
        console.error(error);
        fail(id, file.name);
      }
    }
  };

  const remove = (id: string) => {
    removed.current.add(id);
    const uploaderId = uploaderIds.current.get(id);
    if (uploaderId)
      void uploader.current?.then((uppy) => uppy.removeFile(uploaderId));
    drop(id);
  };

  return { uploads, failed, add, remove, limit };
}

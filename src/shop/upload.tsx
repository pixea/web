"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CloudArrowUpIcon } from "@heroicons/react/24/outline";
import { labels } from "./labels";
import type { Locales } from "@/i18n/locales";

import Uppy, { type Meta } from "@uppy/core";
import AwsS3, { type AwsBody } from "@uppy/aws-s3";
import { s3PluginOptions } from "@/app/[locale]/order/item/[id]/files/s3";
import { addGalleryPhoto } from "@/app/[locale]/gallery/actions";
import { addFileToCartItemAction } from "@/hooks/useCart/actions";
import { SUPPORTED_FILE_TYPES } from "@/utils/file";

async function send(file: File) {
  const uppy = new Uppy<Meta, AwsBody>({
    restrictions: { allowedFileTypes: SUPPORTED_FILE_TYPES },
  }).use(AwsS3, s3PluginOptions);
  try {
    uppy.addFile({ name: file.name, type: file.type, data: file });
    const result = await uppy.upload();
    const response = result?.successful?.[0]?.response;
    const key =
      response?.body?.key ||
      new URL(response?.uploadURL ?? "", location.origin).searchParams.get(
        "key",
      );
    if (typeof key !== "string" || !key) throw new Error("Missing upload");
    return {
      id: crypto.randomUUID(),
      s3Key: key,
      size: file.size,
      name: file.name,
      hasThumbnail: false,
      pieces: 1,
    };
  } finally {
    uppy.destroy();
  }
}
export function Upload({
  locale,
  product,
  gallery,
  line,
  label,
  busy,
}: {
  locale: Locales;
  product?: string;
  gallery?: string;
  line?: string;
  label?: string;
  busy?: (pending: boolean) => void;
}) {
  const t = labels[locale];
  const router = useRouter();
  const [progress, setProgress] = useState("");
  const [failed, setFailed] = useState<string[]>([]);
  async function upload(files: File[]) {
    if (!files.length) return;
    busy?.(true);
    setFailed([]);
    const id = line ?? crypto.randomUUID();
    const errors = [];
    for (const [i, file] of files.entries()) {
      setProgress(t.progress + " " + (i + 1) + " / " + files.length);
      try {
        const photo = await send(file);
        if (gallery) await addGalleryPhoto(gallery, photo);
        else await addFileToCartItemAction(id, product ?? "", photo);
      } catch {
        errors.push(file.name);
      }
    }
    setProgress("");
    setFailed(errors);
    router.refresh();
    busy?.(false);
  }
  return (
    <div>
      <label className={line ? "shop-link relative" : "upload-target"}>
        {!line && <CloudArrowUpIcon className="size-10" />}
        <span>{progress || label || t.upload}</span>
        {!line && <small>JPG · PNG · HEIC · TIFF · PDF</small>}
        <input
          aria-label={label || t.upload}
          className="absolute inset-0 w-full opacity-0 cursor-pointer"
          type="file"
          multiple
          accept={SUPPORTED_FILE_TYPES.join(",")}
          disabled={!!progress}
          onChange={(e) => {
            void upload(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </label>
      {!!failed.length && (
        <p role="alert">
          {t.failed} · {failed.join(", ")}
        </p>
      )}
    </div>
  );
}

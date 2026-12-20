"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CloudArrowUpIcon } from "@heroicons/react/24/outline";
import { studioCopy } from "@/studios/copy";
import { labels } from "./labels";
import type { Locales } from "@/i18n/locales";

import Uppy, { type Meta } from "@uppy/core";
import AwsS3, { type AwsBody } from "@uppy/aws-s3";
import { s3PluginOptions } from "@/app/[locale]/order/item/[id]/files/s3";
import { retryAttachment } from "./upload-retry";
import { addGalleryPhoto } from "@/app/[locale]/gallery/actions";

import { SUPPORTED_FILE_TYPES } from "@/utils/file";

async function send(file: File) {
  const uppy = new Uppy<Meta, AwsBody>({
    restrictions: { allowedFileTypes: SUPPORTED_FILE_TYPES },
  }).use(AwsS3, s3PluginOptions);
  try {
    uppy.addFile({ name: file.name, type: file.type, data: file });
    let result = await uppy.upload();
    if (result?.failed?.length) result = await uppy.retryAll();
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
  gallery,
}: {
  locale: Locales;
  gallery: string;
}) {
  const t = labels[locale];
  const router = useRouter();
  const [progress, setProgress] = useState("");
  const [failed, setFailed] = useState<string[]>([]);
  async function upload(files: File[]) {
    if (!files.length || progress) return;

    setFailed([]);

    const errors = [];
    for (const [i, file] of files.entries()) {
      setProgress(t.progress + " " + (i + 1) + " / " + files.length);
      try {
        const photo = await send(file);
        await retryAttachment(() => addGalleryPhoto(gallery, photo));
      } catch {
        errors.push(file.name);
      }
    }
    setProgress("");
    setFailed(errors);
    router.refresh();
  }
  return (
    <div>
      <label
        className="relative cursor-pointer flex flex-col gap-2 items-center justify-center py-9 border border-dashed rounded-3 border-gray-8 text-gray-11 hover:bg-gray-2 focus-within:ring-2"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void upload(Array.from(e.dataTransfer.files));
        }}
      >
        <CloudArrowUpIcon className="size-10" />
        <span className="text-blue-11 font-medium" aria-live="polite">
          {progress || studioCopy[locale].add}
        </span>
        {!progress && <small>{studioCopy[locale].drop}</small>}
        <input
          aria-label={t.upload}
          className="sr-only"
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

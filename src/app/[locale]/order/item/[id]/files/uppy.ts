import Uppy, { type Meta } from "@uppy/core";
import AwsS3, { type AwsBody } from "@uppy/aws-s3";
import { s3PluginOptions } from "./s3";

export type Uploaded = {
  id: string;
  name: string;
  size: number;
  s3Key: string;
  hasThumbnail: boolean;
};

/** Loaded with the first photo, so the page itself stays light. */
export function createUploader(on: {
  progress: (id: string, percentage: number) => void;
  done: (photo: Uploaded) => void;
  failed: (id: string) => void;
}) {
  const uppy = new Uppy<Meta, AwsBody>({
    autoProceed: true,
    onBeforeFileAdded: (file) => ({ ...file, id: String(file.meta.fileId) }),
  }).use(AwsS3, s3PluginOptions);
  uppy.on("upload-progress", (file) => {
    if (file)
      on.progress(file.id, uppy.getFile(file.id)?.progress.percentage ?? 0);
  });
  uppy.on("upload-success", (file, response) => {
    if (!file) return;
    const s3Key =
      response.body?.key ||
      new URL(
        response.uploadURL ?? "",
        window.location.origin,
      ).searchParams.get("key");
    if (!s3Key) return on.failed(file.id);
    on.done({
      id: file.id,
      name: file.name!,
      size: file.size!,
      s3Key,
      hasThumbnail: false,
    });
  });
  uppy.on("upload-error", (file) => {
    if (file) on.failed(file.id);
  });
  return uppy;
}

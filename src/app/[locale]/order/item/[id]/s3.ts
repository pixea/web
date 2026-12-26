import { MULTIPART_THRESHOLD, PART_SIZE } from "@/utils/file";
import type { AwsS3MultipartOptions } from "@uppy/aws-s3";
import type { Meta } from "@uppy/core";

async function post<T>(
  action: string,
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch("/api/s3/" + action, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) throw new Error("Upload failed", { cause: response });
  return response.json() as Promise<T>;
}

// Uppy still handles progress, retries and chunking. All requests stay on
// the app origin, where the Worker checks the cart and writes to private R2.
export const s3PluginOptions = {
  id: "r2",
  limit: 3,
  getChunkSize: () => PART_SIZE,
  shouldUseMultipart: (file) => !!file.size && file.size > MULTIPART_THRESHOLD,

  async getUploadParameters(file, options) {
    const contentType = file.type || "application/octet-stream";
    const { url } = await post<{ url: string }>(
      "single-part",
      {
        fileSize: file.size,
        contentType,
      },
      options.signal
    );
    return {
      method: "PUT",
      url: new URL(url, window.location.origin).href,
      headers: { "Content-Type": contentType },
    };
  },

  createMultipartUpload(file) {
    return post<{ key: string; uploadId: string }>("multipart", {
      fileSize: file.size,
      contentType: file.type || "application/octet-stream",
    });
  },

  async abortMultipartUpload(_file, { key, uploadId, signal }) {
    if (!uploadId) return;
    const params = new URLSearchParams({ key, uploadId });
    const response = await fetch("/api/s3/multipart?" + params, {
      method: "DELETE",
      signal,
    });
    if (!response.ok)
      throw new Error("Failed to abort upload", { cause: response });
  },

  signPart(_file, { key, uploadId, partNumber }) {
    const params = new URLSearchParams({
      key,
      uploadId,
      partNumber: String(partNumber),
    });
    return { url: "/api/s3/multipart?" + params };
  },

  // The R2 binding has no ListParts operation. Replaying a part replaces
  // its old bytes, so an interrupted upload can safely resend all chunks.
  listParts: () => [],

  completeMultipartUpload(_file, { key, uploadId, parts, signal }) {
    return post<{ location: string; key: string }>(
      "multipart-completion",
      {
        key,
        uploadId,
        parts,
      },
      signal
    );
  },
} satisfies AwsS3MultipartOptions<Meta, Record<string, unknown>>;

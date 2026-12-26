import { MULTIPART_THRESHOLD, PART_SIZE } from "@/utils/file";
import AwsS3, { type AwsS3MultipartOptions } from "@uppy/aws-s3";
import type { Meta } from "@uppy/core";

async function post<T>(
  action: string,
  body: unknown,
  signal?: AbortSignal,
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

const targets = new WeakMap<object, string>();
const delays = [400, 1200];

export async function retry<T>(request: () => Promise<T>) {
  for (const delay of delays) {
    try {
      return await request();
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") throw error;
      const response = error instanceof Error ? error.cause : undefined;
      const status =
        response instanceof Response
          ? response.status
          : (error as { source?: XMLHttpRequest })?.source?.status;
      if (status && status < 500 && status !== 408 && status !== 429)
        throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return request();
}

export const s3PluginOptions = {
  id: "r2",
  limit: 3,
  retryDelays: delays,
  getChunkSize: () => PART_SIZE,
  shouldUseMultipart: (file) => !!file.size && file.size > MULTIPART_THRESHOLD,

  async getUploadParameters(file, options) {
    const contentType = file.type || "application/octet-stream";
    let url = targets.get(file.data);
    if (!url) {
      const result = await retry(() =>
        post<{ url: string }>(
          "single-part",
          { fileSize: file.size, contentType },
          options.signal,
        ),
      );
      url = result.url;
      targets.set(file.data, url);
    }
    return {
      method: "PUT",
      url: new URL(url, window.location.origin).href,
      headers: { "Content-Type": contentType },
    };
  },

  async uploadPartBytes(options) {
    const url = new URL(options.signature.url, window.location.origin);
    if (url.pathname !== "/api/s3/single-part")
      return AwsS3.uploadPartBytes(options);
    try {
      return await retry(() => AwsS3.uploadPartBytes(options));
    } catch (error) {
      if ((error as { source?: XMLHttpRequest }).source?.status !== 409)
        throw error;
      // A lost PUT response leaves the original in R2. Attachment rechecks its owner and size.
      return { ETag: "", location: "/api/s3/download" + url.search };
    }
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
      signal,
    );
  },
} satisfies AwsS3MultipartOptions<Meta, Record<string, unknown>>;

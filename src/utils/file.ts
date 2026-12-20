import type { Meta } from "@uppy/core";

export const MAX_UNAUTHENTICATED_FILE_SIZE = 1024 * 1024 * 32; // 32 MiB
export const MAX_FILE_SIZE = 1024 * 1024 * 1024 * 10; // 10GB

export const MAX_UNAUTHENTICATED_THUMBNAIL_SIZE = 1024 * 1024 * 12; // 12 MiB
export const MAX_THUMBNAIL_SIZE = 20_000_000; // Cloudflare Images binding limit

export const MULTIPART_THRESHOLD = 1024 * 1024 * 48; // 48 MiB
export const PART_SIZE = 8 * 1024 * 1024;

export interface UppyMetadata extends Meta {
  cartId: string;
  itemId: string;
  fileId: string;
}

export const SUPPORTED_FILE_TYPES = [
  "image/*",

  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".tif",
  ".tiff",
  ".psd",
  ".pdf",
  ".svg",
  ".eps",
  ".cdr",
];

export const HEIC_TYPES = ["image/heic", "image/heif"];

export const SUPPORTED_THUMBNAIL_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/x-png",
  "image/webp",
  "image/x-webp",
  "image/avif",
  "image/tiff",
  "image/x-tiff",
  "image/gif",
  "image/svg+xml",
  "image/svg",
  "application/svg+xml",
  ...HEIC_TYPES,
];

// We can preview most types supported for thumbnails with some exceptions
export const UNSUPPORTED_PREVIEW_EXTENSIONS = ["tif", "tiff", "heic", "heif"];

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B"; // Handle 0 bytes case
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024)); // Calculate size index
  const size = bytes / Math.pow(1024, i); // Divide by the appropriate unit
  return `${size.toFixed(1)} ${sizes[i]}`; // Format to 2 decimal places
}

/// <reference types="@cloudflare/workers-types" />

interface CloudflareEnv {
  streamAttachment?: (body: ReadableStream<Uint8Array>) => void;
  ASSETS: Fetcher;
  DB: D1Database;
  PHOTOS: R2Bucket;
  IMAGES?: ImagesBinding;
  CONTACT_LIMIT?: RateLimit;
  ORDER_LIMIT?: RateLimit;
  TIMING_LIMIT?: RateLimit;
  ORDER_METRICS?: AnalyticsEngineDataset;
}

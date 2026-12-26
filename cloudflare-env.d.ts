/// <reference types="@cloudflare/workers-types" />

interface CloudflareEnv {
  DB: D1Database;
  PHOTOS: R2Bucket;
  IMAGES?: ImagesBinding;
  CONTACT_LIMIT?: RateLimit;
  ORDER_LIMIT?: RateLimit;
  TIMING_LIMIT?: RateLimit;
  ORDER_METRICS?: AnalyticsEngineDataset;
}

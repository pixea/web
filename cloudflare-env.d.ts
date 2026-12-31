/// <reference types="@cloudflare/workers-types" />

interface CloudflareEnv {
  recoverOrderMail?: () => { orderId: string; id: string; staff: number }[];
  streamAttachment?: (body: ReadableStream<Uint8Array>) => void;
  ASSETS: Fetcher;
  DB: D1Database;
  PHOTOS: R2Bucket;
  IMAGES?: ImagesBinding;
  CONTACT_LIMIT?: RateLimit;
  ORDER_LIMIT?: RateLimit;
  TIMING_LIMIT?: RateLimit;
  PIXEA_MCP?: "private";
  ORDER_METRICS?: AnalyticsEngineDataset;
}

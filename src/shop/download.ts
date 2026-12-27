import { getCloudflareContext } from "@opennextjs/cloudflare";

export function download(body: ReadableStream<Uint8Array>, init: ResponseInit) {
  const { streamAttachment } = getCloudflareContext().env;
  const headers = new Headers(init.headers);
  if (
    !streamAttachment ||
    !headers.get("content-disposition")?.startsWith("attachment;")
  )
    return new Response(body, init);

  streamAttachment(body);
  headers.delete("content-length");
  return new Response(null, { headers });
}

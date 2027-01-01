import { getCloudflareContext } from "@opennextjs/cloudflare";

export function download(body: ReadableStream<Uint8Array>, init: ResponseInit) {
  const { streamAttachment } = getCloudflareContext().env;
  const headers = new Headers(init.headers);
  if (
    !streamAttachment ||
    !headers.get("content-disposition")?.startsWith("attachment;")
  )
    return new Response(body, init);

  // Workers determine Content-Length from the stream. Preserve backpressure
  // and propagate short reads to the client even after the response starts.
  const length = headers.get("content-length");
  if (length !== null && typeof FixedLengthStream !== "undefined") {
    const { readable, writable } = new FixedLengthStream(Number(length));
    void body.pipeTo(writable).catch(() => undefined);
    streamAttachment(readable);
  } else {
    streamAttachment(body);
  }
  headers.delete("content-length");
  return new Response(null, { headers });
}

// OpenNext wraps the request body in a plain stream. R2 requires a
// known length, so stream through the Workers length check without buffering
// the whole photo. Only the local Node dev server lacks FixedLengthStream.
export type UploadSource = Pick<Request, "body" | "arrayBuffer">;
export async function uploadBody(request: UploadSource, size: number) {
  if (typeof FixedLengthStream === "undefined") {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== size) throw new Error("Incorrect upload size");
    return bytes;
  }
  const { readable, writable } = new FixedLengthStream(size);
  // A pipe error propagates to the readable side and rejects the R2 write.
  void request.body!.pipeTo(writable).catch(() => undefined);
  return readable;
}

import { useEffect, useRef, useState } from "react";
import type { OrderItemFilePayload } from "@/db/validation";
import {
  addFileToCartItemAction,
  removeFileFromCartItemAction,
  stageUploadsAction,
} from "@/hooks/useCart/actions";
import type { EditorView } from "@/hooks/useCart/editor";
import { SUPPORTED_FILE_TYPES } from "@/utils/file";
import { retry } from "@/utils/retry";
import type { createUploader } from "./uppy";

type Refusal = "format" | "size" | "limit";
type Failure = "transfer" | "attach";
type Upload = {
  file: File;
  progress: number;
  /** In storage, but not yet part of the order. */
  photo?: OrderItemFilePayload;
  error?: Failure;
};

const supported = (file: File) =>
  file.type.startsWith("image/") ||
  SUPPORTED_FILE_TYPES.some(
    (format) =>
      format.startsWith(".") && file.name.toLowerCase().endsWith(format),
  );

export function useUploads({
  view,
  save,
  maxSize,
  limit,
}: {
  view: EditorView;
  save: (change: Promise<EditorView>) => Promise<boolean>;
  maxSize: number;
  limit?: number;
}) {
  const { id, productId, files } = view.item;
  const [uploads, setUploads] = useState<Record<string, Upload | undefined>>(
    {},
  );
  // Files we can't print never reach the order, so they don't hold it up.
  const [refused, setRefused] = useState<
    { id: string; name: string; reason: Refusal }[]
  >([]);
  // Pictures the browser can show are previewed from the device.
  const [local, setLocal] = useState<Record<string, File>>({});
  const [urls, setUrls] = useState<Record<string, string>>({});
  const uploader = useRef<Promise<ReturnType<typeof createUploader>>>(null);

  const created = useRef<string[]>([]);
  useEffect(() => {
    const list = created.current;
    return () => list.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const change = (fileId: string, patch: Partial<Upload>) =>
    setUploads((all) => {
      const upload = all[fileId];
      return upload ? { ...all, [fileId]: { ...upload, ...patch } } : all;
    });

  async function attach(photo: OrderItemFilePayload) {
    change(photo.id, { photo, error: undefined });
    const ok = await save(
      retry(() => addFileToCartItemAction(id, productId, photo)),
    );
    if (!ok) return change(photo.id, { error: "attach" });
    setUploads((all) => ({ ...all, [photo.id]: undefined }));
    (await uploader.current)?.removeFile(photo.id);
  }
  const latest = useRef(attach);
  useEffect(() => {
    latest.current = attach;
  });

  async function send(fileId: string, file: File) {
    try {
      uploader.current ??= import("./uppy").then(({ createUploader }) =>
        createUploader({
          progress: (key, progress) => change(key, { progress }),
          done: (photo) => void latest.current(photo),
          failed: (key) => change(key, { error: "transfer" }),
        }),
      );
      const uppy = await uploader.current;
      if (uppy.getFile(fileId)) await uppy.retryUpload(fileId);
      else
        uppy.addFile({
          name: file.name,
          type: file.type,
          data: file,
          meta: { fileId },
        });
    } catch {
      // The code itself may not have arrived. Trying again loads it afresh.
      if (!(await uploader.current?.catch(() => null))) uploader.current = null;
      change(fileId, { error: "transfer" });
    }
  }

  async function add(selected: File[]) {
    let count = files.items.length;
    const checked = selected.map((file) => {
      const reason: Refusal | undefined =
        !file.size || file.size > maxSize
          ? "size"
          : !supported(file)
            ? "format"
            : limit && ++count > limit
              ? "limit"
              : undefined;
      return { id: crypto.randomUUID(), file, reason };
    });
    setRefused(
      checked.flatMap(({ id, file, reason }) =>
        reason ? [{ id, name: file.name, reason }] : [],
      ),
    );
    const batch = checked.filter(({ reason }) => !reason);
    if (!batch.length) return;
    const staged = batch.map(({ id, file }) => ({ id, name: file.name }));
    const pictures = batch.filter(({ file }) =>
      /^image\/(jpeg|png|webp)$/.test(file.type),
    );
    const shown = Object.fromEntries(
      pictures.map(({ id, file }) => [id, URL.createObjectURL(file)]),
    );
    created.current.push(...Object.values(shown));
    setUrls((all) => ({ ...all, ...shown }));
    setLocal((all) => ({
      ...all,
      ...Object.fromEntries(pictures.map(({ id, file }) => [id, file])),
    }));
    setUploads((all) => ({
      ...all,
      ...Object.fromEntries(
        batch.map(({ id, file }) => [id, { file, progress: 0 }]),
      ),
    }));
    if (!(await save(retry(() => stageUploadsAction(id, productId, staged))))) {
      setUploads((all) => ({
        ...all,
        ...Object.fromEntries(batch.map(({ id }) => [id, undefined])),
      }));
      return;
    }
    for (const { id, file } of batch) void send(id, file);
  }

  async function remove(fileId: string) {
    setUploads((all) => ({ ...all, [fileId]: undefined }));
    (await uploader.current?.catch(() => null))?.removeFile(fileId);
    await save(removeFileFromCartItemAction(id, productId, fileId));
  }

  function again(fileId: string) {
    const upload = uploads[fileId];
    if (!upload) return;
    if (upload.photo) return void attach(upload.photo);
    change(fileId, { error: undefined, progress: 0 });
    void send(fileId, upload.file);
  }

  return {
    uploads,
    refused,
    dismiss: () => setRefused([]),
    local,
    urls,
    add,
    remove,
    again,
  };
}

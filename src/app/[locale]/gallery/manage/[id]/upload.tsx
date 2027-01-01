"use client";
import { Button } from "@radix-ui/themes";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { formats, maxBytes } from "@/studios/delivery";
import { reservePhotos } from "@/studios/actions";

type Task = { id: string; file: File };

export default function Upload({
  id,
  remaining,
  sourceId,
  pending,
  sk,
}: {
  id: string;
  remaining: number;
  sourceId?: string;
  pending: string[];
  sk: boolean;
}) {
  const router = useRouter();
  const [errors, setFailed] = useState<Task[]>([]);
  const failed = errors.filter((task) => pending.includes(task.id));
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  async function send(batch: Task[]) {
    const queue = [...batch];
    const retry: Task[] = [];
    setProgress({ done: 0, total: batch.length });
    setFailed([]);
    async function next() {
      while (queue.length) {
        const task = queue.shift()!;
        try {
          const result = await fetch(
            "/api/gallery/" + id + "?photo=" + task.id,
            { method: "PUT", body: task.file },
          );
          if (!result.ok) retry.push(task);
        } catch {
          retry.push(task);
        }
        setProgress((value) => value && { ...value, done: value.done + 1 });
      }
    }
    await Promise.all([next(), next()]);
    setFailed(retry);
    setProgress(undefined);
    router.refresh();
  }
  async function reserve(files: File[]) {
    setError("");
    if (!files.length) return;
    if (files.length > remaining) {
      setError(
        sk
          ? `Vyberte najviac ${remaining} fotiek.`
          : `Choose at most ${remaining} more photos.`,
      );
      return;
    }
    const invalid = files.find(
      (file) =>
        !file.size || file.size > maxBytes || !formats.includes(file.type),
    );
    if (invalid) {
      setError(
        invalid.name +
          " · " +
          (sk
            ? "Vyberte podporovanú fotografiu do 20 MB."
            : "Choose a supported photo up to 20 MB."),
      );
      return;
    }
    setProgress({ done: 0, total: files.length });
    const ids = await reservePhotos(
      id,
      files.map(({ name, size }) => ({ name, size })),
      sourceId,
    ).catch(() => undefined);
    if (!ids) {
      setError(
        sk
          ? "Nahrávanie sa nedá spustiť. Skontrolujte voľné miesta a skúste znova."
          : "Unable to start upload. Check remaining space and retry.",
      );
      setProgress(undefined);
      router.refresh();
      return;
    }
    await send(files.map((file, i) => ({ file, id: ids[i] })));
  }
  return (
    <div className="min-w-0">
      {!failed.length && (
        <label className="inline-flex cursor-pointer items-center rounded-3 bg-blue-9 px-4 py-2 text-white hover:bg-blue-10 focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-blue-11 has-[:disabled]:cursor-default has-[:disabled]:opacity-60">
          {sourceId
            ? sk
              ? "Nahrať úpravu"
              : "Upload edit"
            : sk
              ? "Pridať fotografie"
              : "Add photos"}
          <input
            type="file"
            className="sr-only"
            multiple={!sourceId}
            accept={formats.join(",")}
            disabled={!!progress || !remaining}
            onChange={(event) => {
              const batch = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              void reserve(batch);
            }}
          />
        </label>
      )}
      {!sourceId && (
        <p className="mt-2 text-sm text-gray-11">
          {sk ? "Voľné miesta" : "Remaining slots"} · {remaining}
        </p>
      )}
      <p className="text-sm text-gray-11">
        JPEG, PNG, WebP, AVIF, HEIC · {sk ? "do 20 MB" : "up to 20 MB"}
      </p>
      {progress && (
        <p role="status" className="mt-2 font-medium tabular-nums">
          {sk ? "Nahrávam" : "Uploading"} {progress.done} / {progress.total}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-red-11 break-all">
          {error}
        </p>
      )}
      {!!failed.length && (
        <div role="alert" className="mt-3">
          <p className="break-all">
            {sk ? "Nepodarilo sa nahrať" : "Upload failed"} ·{" "}
            {failed.map((task) => task.file.name).join(", ")}
          </p>
          <Button variant="soft" onClick={() => send(failed)}>
            {sk ? "Skúsiť znova" : "Retry"}
          </Button>
        </div>
      )}
    </div>
  );
}

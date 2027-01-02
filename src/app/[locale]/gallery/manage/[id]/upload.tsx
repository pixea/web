"use client";
import { Action } from "@/components/workspace-ui";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formats, maxBytes } from "@/studios/delivery";
import { reservePhotos } from "@/studios/actions";
import { markPreviews } from "@/studios/watermark";
import { plural } from "@/utils/plural";

/** Photos from a folder keep the name of the folder they were in. */
function sectionOf(file: File, all: File[]) {
  const path = (item: File) => item.webkitRelativePath.split("/");
  const own = path(file);
  if (own.length < 2) return;
  const name =
    own.length > 2
      ? own[1]
      : all.some((item) => path(item).length > 2)
        ? ""
        : own[0];
  return name.trim().slice(0, 60) || undefined;
}

type Task = { id: string; file: File };

export default function Upload({
  id,
  remaining,
  first,
  known,
  watermark,
  pending,
  sk,
}: {
  id: string;
  remaining: number;
  /** Nothing to share yet, so adding photos is the main step. */
  first: boolean;
  /** Name and size of every photo already here. */
  known: string[];
  /** The studio's name when clients only get marked previews. */
  watermark: string | null;
  pending: string[];
  sk: boolean;
}) {
  const router = useRouter();
  const [errors, setFailed] = useState<Task[]>([]);
  const failed = errors.filter((task) => pending.includes(task.id));
  const [error, setError] = useState("");
  const [twice, setTwice] = useState<{ files: File[]; fresh: File[] }>();
  const [paused, setPaused] = useState(false);
  const wait = useRef<{ done: Promise<void>; go: () => void }>(undefined);
  function pause() {
    let go = () => {};
    const done = new Promise<void>((resolve) => {
      go = resolve;
    });
    wait.current = { done, go };
    setPaused(true);
  }
  function resume() {
    wait.current?.go();
    wait.current = undefined;
    setPaused(false);
  }
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  async function send(batch: Task[]) {
    const queue = [...batch];
    const retry: Task[] = [];
    setProgress({ done: 0, total: batch.length });
    setFailed([]);
    async function next() {
      while (queue.length) {
        await wait.current?.done;
        if (!queue.length) return;
        const task = queue.shift()!;
        try {
          const result = await fetch(
            "/api/gallery/" + id + "?photo=" + task.id,
            { method: "PUT", body: task.file },
          );
          if (!result.ok) retry.push(task);
          // Until it is marked clients don't see it. A failed one can be
          // finished under Sharing.
          else if (watermark) await markPreviews(id, [task.id], watermark);
        } catch {
          retry.push(task);
        }
        setProgress((value) => value && { ...value, done: value.done + 1 });
      }
    }
    await Promise.all([next(), next()]);
    setFailed(retry);
    setProgress(undefined);
    resume();
    router.refresh();
  }
  /** Asks first when some of the photos are already in the gallery. */
  function add(files: File[]) {
    const seen = new Set(known);
    const fresh = files.filter(
      (file) => !seen.has(file.name + "/" + file.size),
    );
    if (fresh.length === files.length) void reserve(files);
    else setTwice({ files, fresh });
  }
  async function reserve(files: File[]) {
    setError("");
    setTwice(undefined);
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
      files.map((file) => ({
        name: file.name,
        size: file.size,
        section: sectionOf(file, files),
      })),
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
        <div className="flex flex-wrap gap-3">
          <label
            className={`btn cursor-pointer focus-within:ring-2 focus-within:ring-blue-11 focus-within:ring-offset-2 has-[:disabled]:cursor-default has-[:disabled]:opacity-60 ${
              first ? "btn-main" : "btn-quiet"
            }`}
          >
            {sk ? "Pridať fotografie" : "Add photos"}
            <input
              type="file"
              className="sr-only"
              multiple
              accept={formats.join(",")}
              disabled={!!progress || !remaining}
              onChange={(event) => {
                const batch = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = "";
                add(batch);
              }}
            />
          </label>
          <label className="btn btn-quiet cursor-pointer focus-within:ring-2 focus-within:ring-blue-11 focus-within:ring-offset-2 has-[:disabled]:cursor-default has-[:disabled]:opacity-60 [@media(pointer:coarse)]:hidden">
            {sk ? "Pridať priečinok" : "Add a folder"}
            <input
              type="file"
              className="sr-only"
              multiple
              ref={(input) => {
                input?.setAttribute("webkitdirectory", "");
              }}
              disabled={!!progress || !remaining}
              onChange={(event) => {
                // Folders also hold catalogues and hidden files.
                const batch = Array.from(
                  event.currentTarget.files ?? [],
                ).filter((file) => formats.includes(file.type));
                event.currentTarget.value = "";
                add(batch);
              }}
            />
          </label>
        </div>
      )}
      <p className="mt-2 text-sm text-gray-11">
        {sk ? "Voľné miesta" : "Remaining slots"} · {remaining}
      </p>
      <p className="text-sm text-gray-11">
        JPEG, PNG, WebP, AVIF, HEIC · {sk ? "do 20 MB" : "up to 20 MB"}
      </p>
      <p className="text-sm text-[var(--muted)] [@media(pointer:coarse)]:hidden">
        {sk
          ? "Z priečinkov vzniknú časti galérie, napríklad Obrad a Hostina."
          : "Folders become parts of the gallery, such as Ceremony and Reception."}
      </p>
      {progress && (
        <p role="status" className="mt-2 font-medium tabular-nums">
          {sk ? "Nahrávam" : "Uploading"} {progress.done} / {progress.total}
        </p>
      )}
      {progress && progress.total > 2 && (
        <Action type="button" onClick={paused ? resume : pause}>
          {paused
            ? sk
              ? "Pokračovať"
              : "Resume"
            : sk
              ? "Pozastaviť"
              : "Pause"}
        </Action>
      )}
      {twice && (
        <div role="alert" className="mt-3 grid gap-3">
          <p>
            {sk
              ? "Už v galérii: " +
                plural(
                  twice.files.length - twice.fresh.length,
                  "fotka",
                  "fotky",
                  "fotiek",
                ) +
                "."
              : "Already in the gallery: " +
                plural(
                  twice.files.length - twice.fresh.length,
                  "photo",
                  "photos",
                ) +
                "."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Action type="button" onClick={() => reserve(twice.files)}>
              {sk ? "Nahrať aj tak" : "Upload anyway"}
            </Action>
            <Action
              type="button"
              kind="main"
              onClick={() => reserve(twice.fresh)}
            >
              {sk ? "Preskočiť ich" : "Skip them"}
            </Action>
          </div>
        </div>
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
          <Action onClick={() => send(failed)}>
            {sk ? "Skúsiť znova" : "Retry"}
          </Action>
        </div>
      )}
    </div>
  );
}

"use client";
import {
  useState,
  useRef,
  useEffect,
  useTransition,
  useCallback,
  useSyncExternalStore,
} from "react";
import Image from "next/image";
import {
  Button,
  Dialog,
  Flex,
  IconButton,
  Select,
  Text,
  Tooltip,
} from "@radix-ui/themes";
import {
  ArrowDownTrayIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PrinterIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { Wordmark } from "@/studios/branding";
import { clientPath, type Brand } from "@/studios/address";
import { studioCopy } from "@/studios/copy";
import type { Locales } from "@/i18n/locales";
import type { Photo } from "@/db/validation";
import { labels } from "@/shop/labels";
import styles from "./view.module.css";

type Picture = Pick<Photo, "name" | "id" | "size" | "hasThumbnail">;
type Props = {
  locale: Locales;
  studio: Brand | null;
  title: string;
  token: string;
  revision: number;
  coverId: string | null;
  photos: Picture[];
  products: { id: string; name: string; example: string | null }[];
  print: (data: FormData) => Promise<false>;
};
const subscribe = () => () => {};
const noSelection = () => null;
function savedSelection(key: string) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export default function GalleryView({
  locale,
  studio,
  title,
  token,
  revision,
  coverId,
  photos,
  products,
  print,
}: Props) {
  const t = studioCopy[locale],
    shop = labels[locale];
  const accent = studio?.accent ?? "#2452df";
  // Only retain photo IDs, scoped to this tab and revision. Never store the invitation.
  const key = "pixea:picks:" + photos[0]?.id + ":" + revision;
  const stored = useSyncExternalStore(
    subscribe,
    () => savedSelection(key),
    noSelection,
  );
  const [picks, setPicks] = useState<Set<string>>();
  const selected =
    picks ??
    new Set(
      stored === null
        ? photos.map((p) => p.id)
        : stored.split(",").filter(Boolean),
    );
  function select(next: Set<string>) {
    setPicks(next);
    try {
      sessionStorage.setItem(key, Array.from(next).join(","));
    } catch {
      // Private browsing may disable storage. In-memory selection still works.
    }
  }
  const [active, open] = useState<number | null>(null);
  const [product, setProduct] = useState(products[0]?.id);
  const offer = products.find((p) => p.id === product);
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  const startX = useRef<number | null>(null);
  const all = selected.size === photos.length;
  const cover = photos.find((p) => p.id === coverId) ?? photos[0];
  const current = active === null ? null : photos[active];
  const base = (p: Picture) => "/api/photos/" + p.id + "?gallery=" + token;
  const original = (p: Picture) => base(p) + "&full&download";
  const previewable = (p: Picture) =>
    p.hasThumbnail || /\.(jpe?g|webp|png|gif|avif)$/i.test(p.name);
  const indices = photos.flatMap((p, i) => (selected.has(p.id) ? [i] : []));
  const totalBytes = indices.reduce((sum, i) => sum + photos[i].size, 0);
  const tooLarge = indices.length > 1 && totalBytes > 4_000_000_000;
  const download =
    indices.length === 1
      ? original(photos[indices[0]])
      : "/api/gallery/" +
        token +
        "/download?v=" +
        revision +
        "&photos=" +
        indices.join(",");
  const move = useCallback(
    (delta: number) => {
      open((i) =>
        i === null ? null : (i + photos.length + delta) % photos.length,
      );
    },
    [photos.length],
  );
  useEffect(() => {
    if (active === null) return;
    function handle(e: KeyboardEvent) {
      if (e.key === "ArrowLeft") move(-1);
      if (e.key === "ArrowRight") move(1);
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [active, move]);
  function toggle(p: Picture) {
    const next = new Set(selected);
    if (!next.delete(p.id)) next.add(p.id);
    select(next);
  }
  function check(p: Picture) {
    const on = selected.has(p.id);
    return (
      <button
        type="button"
        className={styles.pick}
        aria-label={(on ? t.removePick : t.pick) + " " + p.name}
        aria-pressed={on}
        style={{ background: on ? accent : undefined }}
        onClick={() => toggle(p)}
      >
        {on && <CheckIcon className="size-5" strokeWidth={2.5} />}
      </button>
    );
  }
  function order() {
    const data = new FormData();
    data.set("product", product);
    for (const id of selected) data.append("photo", id);
    start(async () => {
      setError(false);
      try {
        if ((await print(data)) === false) setError(true);
      } catch {
        setError(true);
      }
    });
  }
  const lang = locale === "sk" ? "en" : "sk";
  return (
    <section className={styles.album}>
      <header className={styles.header}>
        {studio ? (
          <Wordmark studio={studio} />
        ) : (
          <span className="text-2xl tracking-tight font-bold">Pixea</span>
        )}
        <Flex gap="4" align="center">
          {studio && (
            <Text className="hidden sm:inline" size="2" color="gray">
              {t.powered}
            </Text>
          )}
          <a
            href={clientPath(lang, token)}
            hrefLang={lang}
            className="text-sm font-semibold hover:underline"
          >
            {lang.toUpperCase()}
          </a>
        </Flex>
      </header>
      <div className={styles.cover}>
        {cover && previewable(cover) && (
          <Image
            src={base(cover)}
            fill
            unoptimized
            priority
            alt=""
            className="object-cover"
          />
        )}
        <div>
          {studio && (
            <p>
              {t.by} {studio.name}
            </p>
          )}
          <h1>{title}</h1>
        </div>
      </div>
      {photos.length > 0 && (
        <>
          <div className={styles.tools}>
            <Text size="2" color="gray">
              {products.length ? t.hint : t.photos}
            </Text>
            <button
              type="button"
              onClick={() =>
                select(new Set(all ? [] : photos.map((p) => p.id)))
              }
              className="text-sm font-semibold hover:underline"
            >
              {all ? t.none : t.all}
            </button>
          </div>
          <div className={styles.grid}>
            {photos.map((p, i) => (
              <div key={p.id} className={styles.tile}>
                <button
                  type="button"
                  onClick={() => open(i)}
                  aria-label={p.name}
                  className={styles.enlarge}
                >
                  {previewable(p) ? (
                    <Image
                      unoptimized
                      fill
                      src={base(p)}
                      alt={p.name}
                      className="object-cover"
                    />
                  ) : (
                    <span className="break-all p-4">{p.name}</span>
                  )}
                </button>
                {check(p)}
                <a
                  className={styles.save}
                  href={original(p)}
                  aria-label={t.saveOriginal + " " + p.name}
                  download
                >
                  <ArrowDownTrayIcon className="size-5" />
                </a>
              </div>
            ))}
          </div>
          <div className={styles.bar}>
            <div className={styles.summary}>
              <Text size="2" weight="medium" aria-live="polite">
                {t.selected} {selected.size} / {photos.length}
              </Text>
              {!!products.length && (
                <Text className="hidden sm:block" size="1" color="gray">
                  {offer?.example ?? t.printHint}
                </Text>
              )}
            </div>
            {products.length > 1 && (
              <Select.Root value={product} onValueChange={setProduct}>
                <Select.Trigger
                  className={styles.product}
                  variant="ghost"
                  aria-label={shop.product}
                >
                  {offer?.name}
                </Select.Trigger>
                <Select.Content position="popper" side="top">
                  {products.map((p) => (
                    <Select.Item key={p.id} value={p.id}>
                      <Flex direction="column">
                        {p.name}
                        {p.example && <Text size="1">{p.example}</Text>}
                      </Flex>
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            )}
            {products.length === 1 && (
              <Text size="2" weight="medium" className="truncate text-right">
                {products[0].name}
              </Text>
            )}
            {selected.size && !tooLarge ? (
              <Button asChild size="3" variant="soft" highContrast color="gray">
                <a href={download} download aria-label={t.zip}>
                  <ArrowDownTrayIcon className="size-5" />
                  {shop.download}
                </a>
              </Button>
            ) : (
              <Button size="3" variant="soft" color="gray" disabled>
                <ArrowDownTrayIcon className="size-5" />
                {shop.download}
              </Button>
            )}
            {!!products.length && (
              <Button
                size="3"
                disabled={!selected.size}
                loading={pending}
                style={
                  selected.size
                    ? { background: accent, color: "white" }
                    : undefined
                }
                onClick={order}
              >
                <PrinterIcon className="size-5" />
                {t.print}
              </Button>
            )}
            {tooLarge && (
              <Text size="2" role="alert">
                {t.less}
              </Text>
            )}
            {error && (
              <Text size="2" role="alert">
                {t.failure}
              </Text>
            )}
          </div>
        </>
      )}
      <Dialog.Root
        open={current !== null}
        onOpenChange={(v) => {
          if (!v) open(null);
        }}
      >
        <Dialog.Content
          aria-describedby={undefined}
          maxWidth="100vw"
          className={styles.viewer}
          onTouchStart={(e) => {
            startX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (startX.current === null) return;
            const delta = e.changedTouches[0].clientX - startX.current;
            if (Math.abs(delta) > 65) move(delta > 0 ? -1 : 1);
            startX.current = null;
          }}
        >
          {current && (
            <>
              <Flex align="center" justify="between" gap="4">
                <Dialog.Title size="3" mb="0" truncate>
                  {current.name}
                </Dialog.Title>
                <Dialog.Close>
                  <IconButton variant="ghost" color="gray" aria-label={t.close}>
                    <XMarkIcon className="size-6" />
                  </IconButton>
                </Dialog.Close>
              </Flex>
              <div className={styles.stage}>
                {previewable(current) ? (
                  <Image
                    unoptimized
                    fill
                    key={current.id}
                    src={base(current)}
                    alt={current.name}
                    className="object-contain"
                  />
                ) : (
                  <Text className="m-auto break-all">{current.name}</Text>
                )}
                {photos.length > 1 && (
                  <>
                    <IconButton
                      radius="full"
                      aria-label={t.previous}
                      onClick={() => move(-1)}
                    >
                      <ChevronLeftIcon className="size-6" />
                    </IconButton>
                    <IconButton
                      radius="full"
                      aria-label={t.next}
                      onClick={() => move(1)}
                    >
                      <ChevronRightIcon className="size-6" />
                    </IconButton>
                  </>
                )}
              </div>
              <Flex justify="between" align="center" gap="3">
                {check(current)}
                <Text size="2" aria-live="polite">
                  {active! + 1} / {photos.length}
                </Text>
                <Tooltip content={t.saveOriginal}>
                  <IconButton asChild variant="ghost" color="gray">
                    <a
                      download
                      href={original(current)}
                      aria-label={t.saveOriginal}
                    >
                      <ArrowDownTrayIcon className="size-6" />
                    </a>
                  </IconButton>
                </Tooltip>
              </Flex>
            </>
          )}
        </Dialog.Content>
      </Dialog.Root>
    </section>
  );
}

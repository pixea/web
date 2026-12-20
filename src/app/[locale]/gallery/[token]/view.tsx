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
  HeartIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PrinterIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { downloadParts, fileSize, photoCount } from "@/studios/delivery";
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
  products: {
    id: string;
    name: string;
    percent: number;
    example: {
      dimensions: string;
      price: string;
      before: string | null;
    } | null;
  }[];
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
  const saved = new Set(stored?.split(","));
  const selected =
    picks ?? new Set(photos.filter((p) => saved.has(p.id)).map((p) => p.id));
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
  const cover = photos.find((p) => p.id === coverId) ?? photos[0];
  const current = active === null ? null : photos[active];
  const base = (p: Picture) => "/api/photos/" + p.id + "?gallery=" + token;
  const original = (p: Picture) => base(p) + "&full&download";
  const previewable = (p: Picture) =>
    p.hasThumbnail || /\.(jpe?g|webp|png|gif|avif)$/i.test(p.name);
  const totalBytes = photos.reduce((sum, p) => sum + p.size, 0);
  const delivery = downloadParts(photos, token, revision);
  const favourites = downloadParts(photos, token, revision, selected);
  const orderPhotos = selected.size
    ? photos.filter((p) => selected.has(p.id))
    : photos;
  const sample = orderPhotos.find(previewable);
  const [parts, showParts] = useState<"delivery" | "favourites" | null>(null);
  const mainLabel = photos.length === 1 ? t.downloadOne : t.downloadAll;
  function download(kind: "delivery" | "favourites") {
    const main = kind === "delivery";
    const links = main ? delivery : favourites;
    const label = main ? mainLabel : t.zip;
    const content = (
      <>
        <ArrowDownTrayIcon className="size-5 shrink-0" />
        {main ? (
          label
        ) : (
          <>
            <span className="sm:hidden" aria-hidden="true">
              {shop.download}
            </span>
            <span className="sr-only sm:not-sr-only">{label}</span>
          </>
        )}
      </>
    );
    const className = main ? styles.receive : styles.download;
    return links.length === 1 ? (
      <a className={className} href={links[0].href} download>
        {content}
      </a>
    ) : (
      <button
        className={className}
        type="button"
        onClick={() => showParts(kind)}
      >
        {content}
      </button>
    );
  }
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
    if (photos.length === 1) return null;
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
        <HeartIcon
          className="size-5"
          fill={on ? "currentColor" : "none"}
          strokeWidth={2}
        />
      </button>
    );
  }
  function order() {
    const data = new FormData();
    data.set("product", product);
    for (const photo of orderPhotos) data.append("photo", photo.id);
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
  const printLabel = selected.size
    ? t.printPicks
    : photos.length === 1
      ? t.print
      : t.printAll;
  const percent = offer?.percent
    ? offer.percent + (locale === "sk" ? " %" : "%")
    : "";
  const partsList = parts === "delivery" ? delivery : favourites;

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
        <div className={styles.caption}>
          <h1>{title}</h1>
          {photos.length > 0 && (
            <>
              <p>
                {photoCount(photos.length, locale)} · {t.originals} ·{" "}
                {fileSize(totalBytes, locale)}
              </p>
              {download("delivery")}
            </>
          )}
        </div>
      </div>
      {photos.length > 0 && (
        <>
          {offer && (
            <section className={styles.offer} aria-label={t.print}>
              {sample && (
                <div className={styles.proof} aria-hidden="true">
                  <Image
                    unoptimized
                    fill
                    alt=""
                    src={base(sample)}
                    className="object-cover"
                  />
                </div>
              )}
              <div className={styles.pitch}>
                <h2>{percent ? t.incentive(offer.percent) : t.print}</h2>
                <div className={styles.example}>
                  {products.length > 1 ? (
                    <Select.Root value={product} onValueChange={setProduct}>
                      <Select.Trigger
                        variant="ghost"
                        aria-label={shop.product}
                        className={styles.product}
                      >
                        {offer.name}
                      </Select.Trigger>
                      <Select.Content position="popper">
                        {products.map((p) => (
                          <Select.Item key={p.id} value={p.id}>
                            {p.name}
                            {p.example &&
                              " · " +
                                p.example.dimensions +
                                " · " +
                                p.example.price}
                          </Select.Item>
                        ))}
                      </Select.Content>
                    </Select.Root>
                  ) : (
                    offer.name
                  )}
                  {offer.example && (
                    <span>
                      {offer.example.dimensions} ·{" "}
                      {offer.example.before && <s>{offer.example.before}</s>}{" "}
                      <strong>{offer.example.price}</strong> {t.perPhoto}
                    </span>
                  )}
                </div>
              </div>
              <div className={styles.action}>
                <Button
                  size="3"
                  variant="outline"
                  highContrast
                  color="gray"
                  loading={pending}
                  onClick={order}
                >
                  <PrinterIcon className="size-5" />
                  {printLabel}
                  {orderPhotos.length > 1 || selected.size > 0
                    ? " (" + orderPhotos.length + ")"
                    : ""}
                </Button>
                {percent && <span>{t.automatic}</span>}
              </div>
              {error && (
                <Text size="2" color="red" role="alert">
                  {t.failure}
                </Text>
              )}
            </section>
          )}
          {photos.length > 1 && (
            <div className={styles.tools}>
              <Text size="2" color="gray">
                {t.choose}
              </Text>
              <button
                type="button"
                onClick={() =>
                  select(new Set(selected.size ? [] : photos.map((p) => p.id)))
                }
                className="text-sm font-semibold hover:underline"
              >
                {selected.size ? t.none : t.all}
              </button>
            </div>
          )}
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
          {selected.size > 0 && (
            <div className={styles.bar}>
              <Text
                size="2"
                weight="medium"
                aria-live="polite"
                className={styles.summary}
              >
                {t.selected} {selected.size} / {photos.length}
              </Text>
              {download("favourites")}
              {offer && (
                <Button
                  size="3"
                  variant="solid"
                  loading={pending}
                  onClick={order}
                >
                  {t.printPicks}
                  {percent && " · −" + percent}
                </Button>
              )}
              {error && (
                <Text size="2" color="red" role="alert">
                  {t.failure}
                </Text>
              )}
            </div>
          )}
        </>
      )}
      <Dialog.Root
        open={parts !== null}
        onOpenChange={(v) => {
          if (!v) showParts(null);
        }}
      >
        <Dialog.Content maxWidth="430px">
          <Flex justify="between" align="center" gap="4">
            <Dialog.Title mb="0">
              {parts === "delivery" ? mainLabel : t.zip}
            </Dialog.Title>
            <Dialog.Close>
              <IconButton variant="ghost" color="gray" aria-label={t.close}>
                <XMarkIcon className="size-6" />
              </IconButton>
            </Dialog.Close>
          </Flex>
          <Dialog.Description mt="3" size="2">
            {t.split}
          </Dialog.Description>
          <Flex direction="column" gap="2" mt="4">
            {partsList.map((group, i) => (
              <a key={i} href={group.href} className={styles.download} download>
                <ArrowDownTrayIcon className="size-5" />
                {t.part} {i + 1} · {photoCount(group.count, locale)} ·{" "}
                {fileSize(group.size, locale)}
              </a>
            ))}
          </Flex>
        </Dialog.Content>
      </Dialog.Root>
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
                {photos.length > 1 ? check(current) : <span />}
                {photos.length > 1 && (
                  <Text size="2" aria-live="polite">
                    {active! + 1} / {photos.length}
                  </Text>
                )}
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

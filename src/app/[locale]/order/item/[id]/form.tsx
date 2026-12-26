"use client";

import type { Session } from "next-auth";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { debounce } from "radash";
import { useCallback, useMemo, useState } from "react";
import { toSize } from "@/components/shop/print";
import { PrintEditor, type EditorPhoto } from "@/components/shop/print-editor";
import type { Product } from "@/db/schema";
import type { OrderItemPayload, ShoppingCart } from "@/db/validation";
import useCart from "@/hooks/useCart/useCart";
import type { Locales } from "@/i18n/locales";
import { Link, useRouter } from "@/i18n/routing";
import {
  formatFileSize,
  SUPPORTED_FILE_TYPES,
  UNSUPPORTED_PREVIEW_EXTENSIONS,
} from "@/utils/file";
import { calculateItemPrice } from "@/utils/pricing";
import RadioCard from "./configuration/radio-card";
import Textarea from "./configuration/textarea";
import { FileDetails } from "./file-details";
import { useUploads } from "./use-uploads";

type Setting = OrderItemPayload["configuration"][0];
type StoredFile = OrderItemPayload["files"]["items"][0];

/** Bigger originals would be slow to open just for a preview. */
const PREVIEW_LIMIT = 8 * 1024 * 1024;
const extension = (name: string) =>
  name.includes(".") ? name.slice(name.lastIndexOf(".") + 1) : "";

function storedPhoto(file: StoredFile, localUrl?: string): EditorPhoto {
  const type = extension(file.name);
  const thumb = file.hasThumbnail
    ? "/api/s3/thumbnail/" + file.s3Key
    : undefined;
  const sharp =
    thumb &&
    file.size <= PREVIEW_LIMIT &&
    !UNSUPPORTED_PREVIEW_EXTENSIONS.includes(type.toLowerCase());
  return {
    id: file.id,
    name: file.name,
    type: type.toUpperCase(),
    thumb: localUrl ?? thumb,
    src:
      localUrl ??
      (sharp
        ? "/api/s3/download?key=" + encodeURIComponent(file.s3Key)
        : thumb),
    width: file.metadata?.width as number | undefined,
    height: file.metadata?.height as number | undefined,
  };
}

/** Price of a single print, when every print really costs the same. */
function pricePerPrint(
  product: Product,
  size: [number, number],
  configuration: Setting[],
) {
  const price = (count: number, pieces: number) =>
    calculateItemPrice(product, {
      size: { dimensions: size },
      configuration,
      files: { items: Array(count).fill({}), pieces },
    });
  const one = price(1, 1);
  const same = (value: number, times: number) =>
    Math.abs(value - one * times) < 0.005;
  return one > 0 && same(price(1, 20), 20) && same(price(20, 1), 20)
    ? one
    : null;
}

export default function Form({
  session,
  initialCart,
  itemId,
  product,
}: {
  session?: Session | null;
  initialCart: ShoppingCart;
  itemId: string;
  product: Product;
}) {
  const t = useTranslations("OrderItem");
  const print = useTranslations("Print");
  const locale = useLocale() as Locales;
  const format = useFormatter();
  const router = useRouter();
  const {
    cart,
    addFileToCartItem,
    removeFileFromCartItem,
    saveCartItemConfiguration,
    saveCartItemSize,
    savePieces,
  } = useCart(initialCart, { product });
  const item = cart.items?.find(({ id }) => id === itemId);

  const [copies, setCopies] = useState(item?.files?.pieces || 1);
  const sizes = product.size.options.map(
    ({ dimensions }) => dimensions as [number, number],
  );
  const [size, setSize] = useState(item?.size?.dimensions ?? sizes[0]);
  // Preselected options count from the start, so the price is never a surprise.
  const [configuration, setConfiguration] = useState<Setting[]>(() =>
    product.configuration.flatMap(({ id, default: preset }) => {
      const value =
        item?.configuration?.find((setting) => setting.id === id)?.value ??
        preset;
      return value ? [{ id, value }] : [];
    }),
  );
  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const attempt = useCallback(async (change: Promise<unknown>) => {
    setFailed(false);
    try {
      await change;
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  }, []);

  const { uploads, failed: refused, add, remove, limit } = useUploads({
    cartId: cart.id,
    itemId,
    isAuthenticated: !!session?.user,
    onUploaded: (file) =>
      addFileToCartItem(itemId, { ...file, pieces: copies }),
  });
  const stored = item?.files?.items ?? [];
  const uploading = uploads.filter(
    ({ id }) => !stored.some((file) => file.id === id),
  );
  const photos: EditorPhoto[] = [
    ...stored.map((file) =>
      storedPhoto(file, uploads.find(({ id }) => id === file.id)?.url),
    ),
    ...uploading.map(({ id, name, url, progress }) => ({
      id,
      name,
      type: extension(name).toUpperCase(),
      src: url,
      thumb: url,
      progress,
    })),
  ];

  const saveCopies = useMemo(
    () =>
      debounce({ delay: 1000 }, (value: number) =>
        attempt(savePieces(itemId, value)),
      ),
    [attempt, itemId, savePieces],
  );
  const configure = useCallback(
    (setting: Setting) => {
      setConfiguration((current) => [
        ...current.filter(({ id }) => id !== setting.id),
        setting,
      ]);
      void attempt(saveCartItemConfiguration(itemId, setting));
    },
    [attempt, itemId, saveCartItemConfiguration],
  );

  /** Saves whatever was never clicked, such as a preselected size. */
  const finish = async () => {
    saveCopies.cancel();
    setLeaving(true);
    setFailed(false);
    try {
      if (item?.size?.dimensions.join() !== size.join())
        await saveCartItemSize(itemId, { dimensions: size });
      for (const setting of configuration)
        if (
          item?.configuration?.find(({ id }) => id === setting.id)?.value !==
          setting.value
        )
          await saveCartItemConfiguration(itemId, setting);
      if (item?.files?.pieces !== copies) await savePieces(itemId, copies);
      router.push("/order");
    } catch (error) {
      console.error(error);
      setFailed(true);
      setLeaving(false);
    }
  };

  const total = calculateItemPrice(product, {
    ...item,
    size: { dimensions: size },
    configuration,
    files: {
      // Photos still on their way already count towards the price.
      items: [...stored, ...uploading.map(() => ({}) as StoredFile)],
      pieces: copies,
    },
  });

  return (
    <PrintEditor
      title={product.name[locale]}
      back={
        <Link href="/order" className="text-link shrink-0 justify-end">
          {t("back")}
        </Link>
      }
      hint={print("limits", { size: formatFileSize(limit) })}
      photos={photos}
      accept={SUPPORTED_FILE_TYPES.join(",")}
      onAdd={(files) => void add(files)}
      onRemove={(id) => {
        remove(id);
        if (stored.some((file) => file.id === id))
          void attempt(removeFileFromCartItem(itemId, id));
      }}
      photoAction={(id) => {
        const file = stored.find((entry) => entry.id === id);
        return file && <FileDetails file={file} />;
      }}
      problem={
        (refused.length > 0 || failed) && (
          <>
            {failed && <p>{t("failed")}</p>}
            {refused.length > 0 && (
              <p>
                {print("failed")} {refused.join(", ")}
              </p>
            )}
          </>
        )
      }
      sizes={sizes.map((dimensions) => {
        const price = pricePerPrint(product, dimensions, configuration);
        return {
          ...toSize(dimensions),
          detail:
            price === null
              ? undefined
              : print("each", {
                  price: format.number(price, {
                    style: "currency",
                    currency: "EUR",
                  }),
                }),
        };
      })}
      size={toSize(size).id}
      onSize={(id) => {
        const dimensions = sizes.find((option) => toSize(option).id === id);
        if (!dimensions) return;
        setSize(dimensions);
        void attempt(saveCartItemSize(itemId, { dimensions }));
      }}
      options={product.configuration.map((config) => {
        const value = configuration.find(({ id }) => id === config.id)?.value;
        const onChange = (next: string) =>
          configure({ id: config.id, value: next });
        return (
          <section key={config.id}>
            <h2 className="mb-2.5">{config.name[locale]}</h2>
            {config.type === "radio-card" ? (
              <RadioCard config={config} value={value} onChange={onChange} />
            ) : (
              <Textarea config={config} value={value} onChange={onChange} />
            )}
          </section>
        );
      })}
      copies={copies}
      onCopies={(value) => {
        setCopies(value);
        saveCopies(value);
      }}
      total={total}
      action={
        <button
          type="button"
          className="btn btn-main"
          disabled={!stored.length || uploading.length > 0 || leaving}
          onClick={() => void finish()}
        >
          {t("continue")}
        </button>
      }
    />
  );
}

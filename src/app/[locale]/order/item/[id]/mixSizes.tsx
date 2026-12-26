import { Button, Dialog, Flex, Text } from "@radix-ui/themes";
import { RectangleStackIcon } from "@heroicons/react/24/outline";
import Image from "next/image";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import type { EditorView } from "@/hooks/useCart/editor";
import {
  mixSizesAction,
  type PrintSelection,
  type SizeQuote,
} from "@/hooks/useCart/mix";
import { leaveTo } from "@/lib/loading";
import { photoFit } from "@/utils/photo-fit";

type Props = {
  view: EditorView;
  sizes: { dimensions: number[] }[];
  bag: string;
  disabled: boolean;
};

export default function MixSizes({ view, sizes, bag, disabled }: Props) {
  const t = useTranslations("OrderItem");
  const check = useTranslations("PhotoCheck");
  const order = useTranslations("Order");
  const format = useFormatter();
  const { item, saved } = view;
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [mode, setMode] = useState<PrintSelection["mode"]>("move");
  const [target, setTarget] = useState(sizes[0].dimensions.join("x"));
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{
    request: PrintSelection;
    quote: SizeQuote;
  }>();
  const request = useMemo<PrintSelection>(() => {
    const [width, height] = target.split("x").map(Number);
    return {
      saved,
      id: item.id,
      photos,
      mode,
      size: { dimensions: [width, height] },
    };
  }, [saved, item.id, photos, mode, target]);
  const quote = result?.request === request ? result.quote : undefined;
  const sizeLabel = (dimensions: number[]) =>
    dimensions.map((n) => format.number(n / 10)).join(" × ") + " cm";

  useEffect(() => {
    if (!open || !photos.length) return;
    let active = true;
    const timer = setTimeout(async () => {
      const quote = await mixSizesAction(request).catch(
        () => ({ ok: false, error: "changed" }) as const,
      );
      if (active) setResult({ request, quote });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [request, open, photos.length]);

  async function submit() {
    if (!quote?.ok || saving) return;
    setSaving(true);
    try {
      const confirmed = await mixSizesAction(request, quote.delta);
      if (confirmed.ok) return leaveTo(bag);
      setResult({ request, quote: confirmed });
    } catch {
      setResult({ request, quote: { ok: false, error: "changed" } });
    }
    setSaving(false);
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (saving) return;
        if (next) {
          setPhotos([]);
          setMode("move");
          setTarget(sizes[0].dimensions.join("x"));
        }
        setOpen(next);
      }}
    >
      <Dialog.Trigger>
        <Button
          className="self-start"
          variant="soft"
          mt="1"
          disabled={disabled}
        >
          <RectangleStackIcon aria-hidden className="size-4" />
          {t("mix")}
        </Button>
      </Dialog.Trigger>
      <Dialog.Content maxWidth="520px">
        <Dialog.Title mb="1">{t("mix")}</Dialog.Title>
        <Dialog.Description size="2" color="gray" mb="4">
          {t("choosePhotos", { size: sizeLabel(item.size!.dimensions) })}
        </Dialog.Description>
        <fieldset className="min-w-0 flex flex-col gap-3" disabled={saving}>
          <label className="flex items-center justify-between gap-2 font-medium">
            <span className="shrink-0">{t("target")}</span>
            <select
              className="input"
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            >
              {sizes.map(({ dimensions }) => (
                <option key={dimensions.join("x")} value={dimensions.join("x")}>
                  {sizeLabel(dimensions)}
                </option>
              ))}
            </select>
          </label>
          {(["move", "extra"] as const).map((choice) => (
            <label
              key={choice}
              className="flex items-center gap-3 cursor-pointer text-sm min-h-7"
            >
              <input
                type="radio"
                name="mode"
                className="size-5 shrink-0 accent-blue-9"
                checked={mode === choice}
                onChange={() => setMode(choice)}
              />
              {t(choice)}
            </label>
          ))}
          <div className="max-h-[36dvh] overflow-y-auto overscroll-contain border-y border-gray-6 divide-y divide-gray-4">
            {item.files.items.map((file) => {
              const fit = photoFit(file.metadata, request.size.dimensions);
              const warnings = fit
                ? [
                    fit.soft && check("soft"),
                    (fit.trimX || fit.trimY) && t("trim"),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : check("unknown");
              const selected = photos.includes(file.id);
              return (
                <label
                  key={file.id}
                  className="flex items-center gap-3 p-2 cursor-pointer hover:bg-gray-2 has-[:checked]:bg-blue-2"
                >
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-blue-9"
                    checked={selected}
                    onChange={() =>
                      setPhotos(
                        selected
                          ? photos.filter((id) => id !== file.id)
                          : [...photos, file.id],
                      )
                    }
                  />
                  {file.hasThumbnail && (
                    <Image
                      unoptimized
                      src={`/api/s3/thumbnail/${file.s3Key}`}
                      width={48}
                      height={48}
                      alt=""
                      className="size-14 object-cover rounded-2"
                    />
                  )}
                  <Flex direction="column" className="min-w-0">
                    <Text size="2" weight="medium" className="truncate">
                      {file.name}
                    </Text>
                    <Text size="2" color="gray">
                      {sizeLabel(item.size!.dimensions)} ·{" "}
                      {t("copyCount", {
                        count: file.pieces ?? item.files.pieces ?? 1,
                      })}
                    </Text>
                    {selected && warnings && (
                      <Text size="2" className="font-medium text-[var(--danger)]">
                        {warnings}
                      </Text>
                    )}
                  </Flex>
                </label>
              );
            })}
          </div>
          <div aria-live="polite" className="grid gap-3">
            {photos.length > 0 && (
              <Text size="2" weight="medium">
                {t("selected", { count: photos.length })}
              </Text>
            )}
            {quote && !quote.ok && (
              <Text size="2" color="red" highContrast role="alert">
                {quote.error === "changed" ? (
                  <>
                    {t("changed")}{" "}
                    <a className="underline" href={bag}>
                      {t("bag")}
                    </a>
                  </>
                ) : (
                  t(`errors.${quote.error}`)
                )}
              </Text>
            )}
            <Flex
              align="center"
              justify="between"
              wrap="wrap"
              gap="2"
              mt={quote && !quote.ok ? "3" : "0"}
            >
              <Dialog.Close>
                <Button size="3" color="gray" variant="soft">
                  {order("cancel")}
                </Button>
              </Dialog.Close>
              <Button
                size="3"
                onClick={submit}
                disabled={!quote?.ok}
                loading={saving}
              >
                {t("updateBag")}
                {quote?.ok &&
                  quote.delta !== 0 &&
                  " · " +
                    format.number(quote.delta / 100, {
                      style: "currency",
                      currency: "EUR",
                      signDisplay: "exceptZero",
                    })}
              </Button>
            </Flex>
          </div>
        </fieldset>
      </Dialog.Content>
    </Dialog.Root>
  );
}

"use client";

import Image from "next/image";
import { createContext, type ReactNode, useContext, useState } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  MagnifyingGlassPlusIcon,
  PhotoIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { Button, Dialog, IconButton } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import { Framing, type FramingProps } from "./preview";

type Print = Omit<FramingProps, "src"> & {
  src?: string;
  product: string;
  quantity: string;
};
type Selection = { index: number; trigger: HTMLButtonElement };
const OpenPrint = createContext<((selection: Selection) => void) | null>(null);

export function PrintReview({
  prints,
  missing,
  children,
}: {
  prints: Print[];
  missing: string;
  children: ReactNode;
}) {
  const sk = useLocale() === "sk";
  const order = useTranslations("Order");
  const [active, setActive] = useState<Selection>();
  const print = active && prints[active.index];
  function move(step: number) {
    setActive((from) =>
      from && prints[from.index + step]
        ? { ...from, index: from.index + step }
        : from,
    );
  }
  return (
    <OpenPrint value={setActive}>
      <div className="min-w-0 border-t border-gray-6">{children}</div>
      {active && print && (
        <Dialog.Root
          open
          onOpenChange={(open) => {
            if (!open) setActive(undefined);
          }}
        >
          <Dialog.Content
            maxWidth="760px"
            size={{ initial: "2", xs: "3" }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              active.trigger.focus();
            }}
            onKeyDown={(event) => {
              if (
                event.altKey ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey
              )
                return;
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
                return;
              event.preventDefault();
              move(event.key === "ArrowRight" ? 1 : -1);
            }}
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              {prints.length > 1 && (
                <div className="flex items-center gap-2 xs:gap-3">
                  <IconButton
                    size="3"
                    variant="soft"
                    radius="full"
                    aria-label={
                      sk ? "Predchádzajúca fotografia" : "Previous photo"
                    }
                    aria-keyshortcuts="ArrowLeft"
                    className="aria-disabled:cursor-default aria-disabled:opacity-40"
                    aria-disabled={active.index === 0}
                    tabIndex={active.index === 0 ? -1 : undefined}
                    onClick={() => move(-1)}
                  >
                    <ChevronLeftIcon className="size-5" />
                  </IconButton>
                  <span
                    className="whitespace-nowrap text-sm font-medium tabular-nums"
                    aria-live="polite"
                  >
                    {active.index + 1} / {prints.length}
                  </span>
                  <IconButton
                    size="3"
                    variant="soft"
                    radius="full"
                    aria-label={sk ? "Ďalšia fotografia" : "Next photo"}
                    aria-keyshortcuts="ArrowRight"
                    className="aria-disabled:cursor-default aria-disabled:opacity-40"
                    aria-disabled={active.index === prints.length - 1}
                    tabIndex={
                      active.index === prints.length - 1 ? -1 : undefined
                    }
                    onClick={() => move(1)}
                  >
                    <ChevronRightIcon className="size-5" />
                  </IconButton>
                </div>
              )}
              <Dialog.Close>
                <Button
                  className="ml-auto"
                  size="3"
                  variant="soft"
                  aria-label={order("close")}
                >
                  <span className="hidden xs:inline">{order("close")}</span>
                  <XMarkIcon aria-hidden className="size-5 xs:hidden" />
                </Button>
              </Dialog.Close>
            </div>
            <div aria-live="polite" aria-atomic>
              <Dialog.Title mb="1" className="break-all">
                {print.file.name}
              </Dialog.Title>
              <Dialog.Description size="2" className="break-words">
                {print.product} ·{" "}
                <span className="whitespace-nowrap">
                  {print.size.join(" × ")} mm
                </span>
                <span className="hidden min-[375px]:inline"> · </span>
                <strong className="block min-[375px]:inline whitespace-nowrap">
                  {print.quantity}
                </strong>
              </Dialog.Description>
            </div>
            {print.src ? (
              <Framing
                key={active.index}
                file={print.file}
                size={print.size}
                src={print.src}
                staff
              />
            ) : (
              <p
                className="my-3 grid h-[min(74vw,52dvh)] place-items-center rounded-2 bg-gray-2"
                role="status"
              >
                {missing}
              </p>
            )}
          </Dialog.Content>
        </Dialog.Root>
      )}
    </OpenPrint>
  );
}

export function PrintPreview({
  index,
  src,
  label,
}: {
  index: number;
  src?: string;
  label: string;
}) {
  const open = useContext(OpenPrint);
  const t = useTranslations("Correction");
  const [unavailable, setUnavailable] = useState(false);
  return (
    <button
      type="button"
      className="relative grid h-24 w-28 max-w-[42%] shrink-0 place-items-center rounded-2 bg-gray-2 hover:ring-2 hover:ring-blue-8 focus-visible:outline-blue-11"
      aria-label={t("open") + " · " + label}
      aria-haspopup="dialog"
      onClick={(event) => open?.({ index, trigger: event.currentTarget })}
    >
      {src && !unavailable ? (
        <Image
          unoptimized
          src={src + "&preview=1"}
          width={120}
          height={96}
          alt=""
          className="size-full rounded-2 object-contain"
          onError={() => setUnavailable(true)}
        />
      ) : (
        <PhotoIcon className="size-6 text-gray-11" />
      )}
      <span className="absolute bottom-1 right-1 rounded-full bg-panel-solid p-1 text-blue-11">
        <MagnifyingGlassPlusIcon className="size-4" />
      </span>
    </button>
  );
}

import { ArrowDownTrayIcon } from "@heroicons/react/24/solid";
import { Dialog } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import type { OrderItemFilePayload } from "@/db/validation";
import { formatFileSize } from "@/utils/file";

/** What a print professional wants to know, one click away. */
export function FileDetails({
  file: { name, size, s3Key, metadata },
}: {
  file: OrderItemFilePayload;
}) {
  const t = useTranslations("Order");
  const print = useTranslations("Print");
  const { width, height, density, channels, hasProfile } = metadata ?? {};
  const facts = [
    size ? formatFileSize(size) : null,
    width && height ? `${width} × ${height} px` : null,
    density ? `${density} DPI` : null,
    channels === 3 ? "sRGB" : channels === 4 ? "CMYK" : null,
    hasProfile ? "ICC" : null,
  ].filter(Boolean);
  return (
    <Dialog.Root>
      <Dialog.Trigger>
        <button type="button" className="text-link self-start text-sm">
          {print("details")}
        </button>
      </Dialog.Trigger>
      <Dialog.Content maxWidth="28rem" aria-describedby={undefined}>
        <Dialog.Title size="5" className="break-all">
          {name}
        </Dialog.Title>
        <p className="tabular-nums text-[var(--muted)]">{facts.join(", ")}</p>
        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <a
            href={`/api/s3/download?key=${encodeURIComponent(s3Key)}`}
            target="_blank"
            download={name}
            className="btn btn-quiet"
          >
            <ArrowDownTrayIcon aria-hidden className="size-4" />
            {t("download")}
          </a>
          <Dialog.Close>
            <button type="button" className="btn btn-main">
              {t("close")}
            </button>
          </Dialog.Close>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}

"use client";

import { useState } from "react";
import Image from "next/image";
import { Link, useRouter } from "@/i18n/navigation";
import {
  QrCodeIcon,
  LinkIcon,
  DevicePhoneMobileIcon,
  EnvelopeIcon,
} from "@heroicons/react/24/outline";
import { Dialog } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import { inviteAction } from "@/hooks/useCart/sharing";
import type { EditorView } from "@/hooks/useCart/editor";
import { AccessControl } from "../../../shared-cart";
import { useToast } from "@/components/toast/toast";

type Props = {
  view: Pick<EditorView, "cartId" | "share"> & {
    item: { id: string; productId: string };
  };
  authenticated: boolean;
  disabled?: boolean;
  redirect: string;
  sync?: (view: EditorView) => void;
  dimensions?: number[];
  shared: boolean;
};

export default function Phone({
  view,
  sync,
  dimensions,
  shared,
  authenticated,
  redirect,
  disabled,
}: Props) {
  const t = useTranslations("Phone");
  const locale = useLocale();
  const router = useRouter();
  const { show } = useToast();
  const [code, setCode] = useState(false);
  const {
    item: { id, productId },
    share,
  } = view;
  const [invite, setInvite] = useState<{
    url: string;
    qr: string;
    id: string;
  }>();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const [open, setOpen] = useState(false);
  async function start() {
    if (invite && invite.id === share?.id && share.expires > Date.now())
      return setCode(true);
    setBusy(true);
    setCopied(false);
    setManual(false);
    try {
      const { token, view: next } = await inviteAction(
        id,
        productId,
        view.cartId,
        dimensions,
      );
      if (sync) sync(next);
      else router.refresh();
      const url = location.origin + "/phone/" + locale + "#" + token;
      const QRCode = await import("qrcode");
      const qr = await QRCode.toDataURL(url, {
        width: 640,
        margin: 4,
        errorCorrectionLevel: "L",
      });
      setInvite({ url, qr, id: next.share!.id });
      setCode(true);
    } catch {
      show({ type: "error", message: t("failed") });
    } finally {
      setBusy(false);
    }
  }
  if (shared || share?.joined)
    return <AccessControl share={share} shared={shared} />;
  return (
    <div className="grid gap-1">
      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          if (!busy) {
            setOpen(next);
            setCode(false);
          }
        }}
      >
        <Dialog.Trigger>
          <button
            type="button"
            className="text-link justify-self-start gap-2 text-left"
            disabled={disabled}
          >
            <DevicePhoneMobileIcon aria-hidden className="size-5 shrink-0" />
            {t("title")}
          </button>
        </Dialog.Trigger>
        <Dialog.Content maxWidth="430px">
          <Dialog.Title>{t("title")}</Dialog.Title>
          {code && invite && share?.id === invite.id ? (
            <>
              <Dialog.Description size="2">{t("scan")}</Dialog.Description>
              <Image
                unoptimized
                src={invite.qr}
                alt={t("code")}
                width={640}
                height={640}
                className="mx-auto my-3 w-full max-w-[310px] rounded-xl"
              />
              <p className="mb-5 text-center text-sm font-medium text-[var(--muted)]">
                {t("once")}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  className="btn btn-main gap-2"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(invite.url);
                      setCopied(true);
                      show({ type: "success", message: t("copied") });
                    } catch {
                      setManual(true);
                      show({ type: "error", message: t("failed") });
                    }
                  }}
                >
                  <LinkIcon aria-hidden className="size-5" />
                  {t(copied ? "copied" : "copy")}
                </button>
                <Dialog.Close>
                  <button className="text-link">{t("close")}</button>
                </Dialog.Close>
              </div>
              {manual && (
                <input
                  readOnly
                  aria-label={t("copy")}
                  value={invite.url}
                  className="input mt-3 w-full"
                  onFocus={(event) => event.target.select()}
                />
              )}
            </>
          ) : (
            <>
              <Dialog.Description size="3" className="text-[var(--muted)]">
                {t(authenticated ? "account" : "benefit")}
              </Dialog.Description>
              <div className="mt-5 grid gap-3">
                {!authenticated && (
                  <Link
                    className="btn btn-main"
                    href={{ pathname: "/auth", query: { redirect } }}
                  >
                    <EnvelopeIcon aria-hidden className="size-5" />
                    {t("email")}
                  </Link>
                )}
                <button
                  type="button"
                  className={authenticated ? "btn btn-main" : "btn btn-quiet"}
                  onClick={start}
                  disabled={busy}
                >
                  <QrCodeIcon aria-hidden className="size-5" />
                  {t("qr")}
                </button>
                <p className="text-center text-sm text-[var(--muted)]">
                  {t("qrHint")}
                </p>
                <Dialog.Close>
                  <button className="text-link justify-self-center">
                    {t("close")}
                  </button>
                </Dialog.Close>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Root>
      {share && !open && <AccessControl share={share} shared={shared} />}
    </div>
  );
}

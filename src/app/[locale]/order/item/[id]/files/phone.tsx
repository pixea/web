import { useEffect, useState } from "react";
import Image from "next/image";
import { QrCodeIcon } from "@heroicons/react/24/outline";
import { Button, Dialog, Flex, Text } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import {
  phoneUpdatesAction,
  startPhoneAction,
  stopPhoneAction,
} from "@/hooks/useCart/actions";
import type { EditorView } from "@/hooks/useCart/editor";

type Props = {
  view: EditorView;
  sync: (view: EditorView) => void;
};

export default function Phone({ view, sync }: Props) {
  const t = useTranslations("Phone");
  const locale = useLocale();
  const {
    item: { id, productId, phone },
    saved,
  } = view;
  const [qr, setQR] = useState<{ id: string; data: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!phone) return;
    let active = true;
    let pending = false;
    const timer = setInterval(async () => {
      if (pending) return;
      pending = true;
      try {
        const update = await phoneUpdatesAction(id, productId, saved);
        if (!active) return;
        if (update === null) return window.location.reload();
        if (update) sync(update);
      } catch {
        if (active && Date.now() >= phone.expires) window.location.reload();
      } finally {
        pending = false;
      }
    }, 1800);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [phone, id, productId, saved, sync]);

  async function start() {
    setBusy(true);
    setError(false);
    try {
      const { token, view } = await startPhoneAction(id, productId);
      sync(view);
      const QRCode = await import("qrcode");
      const data = await QRCode.toDataURL(
        window.location.origin + "/phone/" + locale + "#" + token,
        { width: 480, margin: 4 },
      );
      setQR({ id: view.item.phone!.id, data });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    if (!phone || busy) return;
    setBusy(true);
    setError(false);
    try {
      sync(await stopPhoneAction(id, productId, phone.id));
      setQR(undefined);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const failure = error && (
    <Text role="alert" size="2" color="red">
      {t("failed")}
    </Text>
  );
  return (
    <div className={phone ? "mt-3" : "hidden md:block mt-3"}>
      {phone ? (
        <Flex gap="2" align="center" justify="center" wrap="wrap">
          <Text size="2" role="status">
            {t(phone.paired ? "connected" : "waiting")}
          </Text>
          <Button size="2" variant="soft" onClick={stop} loading={busy}>
            {t("stop")}
          </Button>
          {qr?.id === phone.id && !phone.paired && (
            <Dialog.Root
              open
              onOpenChange={(open) => {
                if (!open) void stop();
              }}
            >
              <Dialog.Content maxWidth="430px">
                <Dialog.Title>{t("title")}</Dialog.Title>
                <Dialog.Description size="2">{t("scan")}</Dialog.Description>
                <Image
                  unoptimized
                  src={qr.data}
                  alt={t("code")}
                  width={480}
                  height={480}
                  className="mx-auto my-2 max-h-[55vh] w-auto max-w-full"
                />
                {failure}
                <Flex justify="end">
                  <Button variant="soft" onClick={stop} loading={busy}>
                    {t("stop")}
                  </Button>
                </Flex>
              </Dialog.Content>
            </Dialog.Root>
          )}
        </Flex>
      ) : (
        <Button size="2" variant="soft" onClick={start} loading={busy}>
          <QrCodeIcon className="size-5" />
          {t("title")}
        </Button>
      )}
      {failure}
    </div>
  );
}

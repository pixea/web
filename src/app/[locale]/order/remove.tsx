"use client";

import { AlertDialog, Button } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { removeCartItemAction } from "@/hooks/useCart/actions";
import { useToast } from "@/components/toast/toast";

export function RemovalNotice({ count }: { count: number }) {
  const t = useTranslations("Order");
  const { show } = useToast();
  const previous = useRef(count);
  useEffect(() => {
    if (count < previous.current)
      show({ type: "success", message: t("removed") });
    previous.current = count;
  }, [count, show, t]);
  return null;
}

export default function Remove({ id, count }: { id: string; count: number }) {
  const t = useTranslations("Order");
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function remove() {
    setFailed(false);
    setPending(true);
    try {
      await removeCartItemAction(id);
      router.refresh();
    } catch {
      setFailed(true);
      setPending(false);
    }
  }
  return (
    <AlertDialog.Root onOpenChange={() => setFailed(false)}>
      <AlertDialog.Trigger>
        <button type="button" className="text-link !text-[var(--muted)]">
          {t("removeItem")}
        </button>
      </AlertDialog.Trigger>
      <AlertDialog.Content
        maxWidth="420px"
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault();
        }}
      >
        <AlertDialog.Title>{t("removeItem")}</AlertDialog.Title>
        <AlertDialog.Description>
          {t("removeConfirm", { count })}
        </AlertDialog.Description>
        {failed && (
          <p className="mt-3 text-red-11" role="alert">
            {t("removeFailed")}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <AlertDialog.Cancel>
            <Button
              type="button"
              color="gray"
              variant="soft"
              disabled={pending}
            >
              {t("cancel")}
            </Button>
          </AlertDialog.Cancel>
          <Button
            type="button"
            color="red"
            highContrast
            loading={pending}
            onClick={remove}
          >
            {t("remove")}
          </Button>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Root>
  );
}

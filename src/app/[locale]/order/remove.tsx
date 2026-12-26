"use client";

import { AlertDialog, Button } from "@radix-ui/themes";
import { TrashIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/routing";
import { removeCartItemAction } from "@/hooks/useCart/actions";

export function RemovalNotice({ count }: { count: number }) {
  const t = useTranslations("Order");
  const [previous, setPrevious] = useState(count);
  const [visible, setVisible] = useState(false);
  if (previous !== count) {
    setPrevious(count);
    setVisible(count < previous);
  }
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setVisible(false), 3000);
    return () => clearTimeout(timer);
  }, [visible, count]);

  return (
    <div
      role="status"
      className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 pointer-events-none"
    >
      {visible && (
        <span
          key={count}
          className="block rounded-md bg-gray-12 text-gray-1 px-4 py-2 shadow-md whitespace-nowrap"
        >
          {t("removed")}
        </span>
      )}
    </div>
  );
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
        <Button
          type="button"
          className="ml-auto min-h-10"
          color="gray"
          variant="ghost"
        >
          <TrashIcon className="size-4" />
          {t("removeItem")}
        </Button>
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

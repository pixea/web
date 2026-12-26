"use client";

import { Button, Text } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/routing";
import { removeCartItemAction } from "@/hooks/useCart/actions";

export default function Remove({ id }: { id: string }) {
  const t = useTranslations("Order");
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function remove() {
    setPending(true);
    try {
      await removeCartItemAction(id);
      router.refresh();
    } catch {
      setFailed(true);
      setPending(false);
    }
  }
  if (!confirm)
    return (
      <Button color="gray" variant="ghost" onClick={() => setConfirm(true)}>
        {t("removeItem")}
      </Button>
    );
  return (
    <>
      {failed && (
        <Text color="red" role="alert">
          {t("removeFailed")}
        </Text>
      )}
      <Button
        color="gray"
        variant="ghost"
        disabled={pending}
        onClick={() => setConfirm(false)}
      >
        {t("cancel")}
      </Button>
      <Button color="red" variant="soft" loading={pending} onClick={remove}>
        {t("removeItem")}
      </Button>
    </>
  );
}

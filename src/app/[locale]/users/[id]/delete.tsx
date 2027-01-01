"use client";

import { AlertDialog } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import { useActionState, useEffect } from "react";
import { useActionToast } from "@/components/toast/toast";
import { Action } from "@/components/workspace-ui";
import { useRouter } from "@/i18n/navigation";
import type { ActionState } from "@/lib/utils";
import { deleteUserAction } from "../actions";

export default function DeleteUser({ id, name }: { id: string; name: string }) {
  const t = useTranslations("Records");
  const router = useRouter();
  const [state, remove, pending] = useActionState(
    deleteUserAction,
    {} as ActionState,
  );
  useActionToast(state);
  useEffect(() => {
    if (state.result === "success") router.replace("/users");
  }, [state, router]);
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger>
        <Action kind="danger" type="button" loading={pending}>
          {t("delete")}
        </Action>
      </AlertDialog.Trigger>
      <AlertDialog.Content maxWidth="400px">
        <AlertDialog.Title className="break-words">
          {t("confirm", { name })}
        </AlertDialog.Title>
        <AlertDialog.Description>{t("permanent")}</AlertDialog.Description>
        <form action={remove} className="mt-6 flex justify-end gap-3">
          <input type="hidden" name="id" value={id} />
          <AlertDialog.Cancel>
            <Action type="button">{t("cancel")}</Action>
          </AlertDialog.Cancel>
          <Action kind="danger" type="submit" loading={pending}>
            {t("delete")}
          </Action>
        </form>
      </AlertDialog.Content>
    </AlertDialog.Root>
  );
}

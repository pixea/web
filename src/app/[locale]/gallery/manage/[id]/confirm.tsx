"use client";

import { Action } from "@/components/workspace-ui";
import { AlertDialog } from "@radix-ui/themes";

export default function Confirm({
  sk,
  form,
  photo,
}: {
  sk: boolean;
  form: string;
  photo?: string;
}) {
  const remove = photo !== undefined;
  const action = remove
    ? sk
      ? "Odobrať"
      : "Remove"
    : sk
      ? "Ukončiť zdieľanie"
      : "Stop sharing";
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger>
        <Action kind="danger" type="button">
          {action}
        </Action>
      </AlertDialog.Trigger>
      <AlertDialog.Content maxWidth="26rem">
        <AlertDialog.Title>
          {remove
            ? sk
              ? "Odobrať fotografiu z galérie?"
              : "Remove this photo from the gallery?"
            : sk
              ? "Ukončiť zdieľanie galérie?"
              : "Stop sharing this gallery?"}
        </AlertDialog.Title>
        <AlertDialog.Description className="break-words">
          {remove
            ? photo
            : sk
              ? "Odkaz prestane fungovať. Stiahnuté súbory zostanú klientom."
              : "The link will stop working. Clients keep files already downloaded."}
        </AlertDialog.Description>
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <AlertDialog.Cancel>
            <Action>{sk ? "Zrušiť" : "Cancel"}</Action>
          </AlertDialog.Cancel>
          <AlertDialog.Action>
            <Action
              kind="danger"
              type="submit"
              form={form}
              name="operation"
              value={remove ? "remove" : "stop"}
            >
              {action}
            </Action>
          </AlertDialog.Action>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Root>
  );
}

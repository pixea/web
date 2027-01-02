"use client";

import { AlertDialog } from "@radix-ui/themes";
import { Action } from "@/components/workspace-ui";

export default function Confirm({ sk }: { sk: boolean }) {
  const action = sk ? "Ukončiť zdieľanie" : "Stop sharing";
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger>
        <Action kind="danger" type="button">
          {action}
        </Action>
      </AlertDialog.Trigger>
      <AlertDialog.Content maxWidth="26rem">
        <AlertDialog.Title>
          {sk ? "Ukončiť zdieľanie galérie?" : "Stop sharing this gallery?"}
        </AlertDialog.Title>
        <AlertDialog.Description className="break-words">
          {sk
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
              form="stop-sharing"
              name="operation"
              value="stop"
            >
              {action}
            </Action>
          </AlertDialog.Action>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Root>
  );
}

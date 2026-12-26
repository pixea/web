"use client";

import { AlertDialog, Button } from "@radix-ui/themes";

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
        <Button type="button" color="red" variant={remove ? "ghost" : "soft"}>
          {action}
        </Button>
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
            <Button color="gray" variant="soft">
              {sk ? "Zrušiť" : "Cancel"}
            </Button>
          </AlertDialog.Cancel>
          <AlertDialog.Action>
            <Button
              type="submit"
              form={form}
              name="operation"
              value={remove ? "remove" : "stop"}
              color="red"
              highContrast
            >
              {action}
            </Button>
          </AlertDialog.Action>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Root>
  );
}

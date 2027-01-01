"use client";

import { AlertDialog } from "@radix-ui/themes";
import { useState, useTransition } from "react";
import { useToast } from "@/components/toast/toast";
import { Action } from "@/components/workspace-ui";
import { remindPayment } from "@/shop/payment-actions";

export default function Remind({
  id,
  reference,
  email,
  sk,
}: {
  id: string;
  reference: string;
  email: string;
  sk: boolean;
}) {
  const { show } = useToast();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <AlertDialog.Root open={open} onOpenChange={setOpen}>
      <AlertDialog.Trigger>
        <Action type="button">
          {sk ? "Pripomenúť" : "Remind"}
          <span className="sr-only"> {reference}</span>
        </Action>
      </AlertDialog.Trigger>
      <AlertDialog.Content maxWidth="440px">
        <AlertDialog.Title>
          {sk ? "Pripomenúť platbu?" : "Send a payment reminder?"}
        </AlertDialog.Title>
        <AlertDialog.Description className="[overflow-wrap:anywhere]">
          {sk
            ? `Na ${email} pošleme e-mail, že za objednávku ${reference} zatiaľ neprišla platba, s odkazom na platobné údaje.`
            : `We’ll email ${email} that the payment for order ${reference} hasn’t arrived, with a link to the bank details.`}
        </AlertDialog.Description>
        <div className="mt-6 flex justify-end gap-3">
          <AlertDialog.Cancel>
            <Action type="button">{sk ? "Zrušiť" : "Cancel"}</Action>
          </AlertDialog.Cancel>
          <Action
            kind="main"
            type="button"
            loading={pending}
            onClick={() =>
              start(async () => {
                const result = await remindPayment(id).catch(() => "invalid");
                setOpen(false);
                const done = result === "sent" || result === "pending";
                show({
                  type: done ? "success" : "error",
                  message: done
                    ? result === "sent"
                      ? sk
                        ? "Pripomienka je odoslaná"
                        : "Reminder sent"
                      : sk
                        ? "Pripomienka čaká na odoslanie"
                        : "The reminder is waiting to be sent"
                    : result === "changed"
                      ? sk
                        ? "Objednávka už pripomienku nepotrebuje. Obnovte stránku."
                        : "The order no longer needs a reminder. Reload the page."
                      : sk
                        ? "E-mail sa odtiaľto nedá odoslať."
                        : "Emails can’t be sent from here.",
                });
              })
            }
          >
            {sk ? "Poslať e-mail" : "Send email"}
          </Action>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Root>
  );
}

"use client";

import { Action } from "@/components/workspace-ui";
import { useTransition } from "react";
import { useToast } from "@/components/toast/toast";
import { retry } from "@/shop/production";

export default function Retry({ id, sk }: { id: string; sk: boolean }) {
  const { show } = useToast();
  const [pending, start] = useTransition();
  return (
    <Action
      type="button"
      loading={pending}
      onClick={() =>
        start(async () => {
          const result = await retry(id).catch(() => "failed");
          show(
            result === "sent"
              ? { type: "success", message: sk ? "Odoslané." : "Sent." }
              : {
                  type: "error",
                  message: sk
                    ? "E-mail sa znova nepodarilo odoslať. Dôvod nájdete pri e-maile."
                    : "The email couldn’t be sent again. See the reason next to it.",
                },
          );
        })
      }
    >
      {sk ? "Skúsiť znova" : "Retry delivery"}
    </Action>
  );
}

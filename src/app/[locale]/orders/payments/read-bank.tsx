"use client";

import { useTransition } from "react";
import { useToast } from "@/components/toast/toast";
import { Action } from "@/components/workspace-ui";
import { readBank } from "@/shop/payment-actions";

/** For when somebody has just said they paid. */
export default function ReadBank({ sk }: { sk: boolean }) {
  const { show } = useToast();
  const [pending, start] = useTransition();
  const texts = {
    read: sk ? "Účet je načítaný." : "The account has been read.",
    busy: sk
      ? "Účet sa práve načítava. Skúste to o pol minúty."
      : "The account is being read right now. Try again in half a minute.",
    off: sk ? "Banka tu nie je pripojená." : "The bank isn’t connected here.",
    failed: sk
      ? "Banka neodpovedala. Skúste to neskôr."
      : "The bank didn’t answer. Try again later.",
  };
  return (
    <Action
      type="button"
      loading={pending}
      onClick={() =>
        start(async () => {
          const result = await readBank().catch(() => "failed" as const);
          show({
            type: result === "read" ? "success" : "error",
            message: texts[result],
          });
        })
      }
    >
      {sk ? "Načítať nové pohyby" : "Read new movements"}
    </Action>
  );
}

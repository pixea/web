"use client";

import { useTransition } from "react";
import { useToast } from "@/components/toast/toast";
import { Action } from "@/components/workspace-ui";
import { markMonthSent } from "./actions";

/** Remembers that the accountant has this month. */
export default function Sent({
  period,
  revision,
  sent,
  sk,
}: {
  period: string;
  revision: string;
  sent: boolean;
  sk: boolean;
}) {
  const { show } = useToast();
  const [pending, start] = useTransition();
  return (
    <Action
      type="button"
      loading={pending}
      onClick={() =>
        start(async () => {
          const saved = await markMonthSent(
            period,
            sent ? null : revision,
          ).catch(() => false);
          if (!saved)
            show({
              type: "error",
              message: sk
                ? "Údaje sa zmenili. Obnovte stránku."
                : "The figures changed. Reload the page.",
            });
        })
      }
    >
      {sent
        ? sk
          ? "Zrušiť označenie"
          : "Not sent yet"
        : sk
          ? "Označiť ako odoslané účtovníkovi"
          : "Mark as sent to the accountant"}
    </Action>
  );
}

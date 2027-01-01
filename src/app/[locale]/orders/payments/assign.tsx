"use client";

import { useTransition } from "react";
import { useToast } from "@/components/toast/toast";
import { Action } from "@/components/workspace-ui";
import { confirmLink } from "@/shop/transfer-actions";
import type { Target } from "@/shop/transfer-link";

/** Places a transfer with the one order that waits for the same amount. */
export default function Assign({
  id,
  version,
  target,
  sk,
}: {
  id: string;
  version: number;
  target: Target;
  sk: boolean;
}) {
  const { show } = useToast();
  const [pending, start] = useTransition();
  return (
    <Action
      kind="main"
      type="button"
      loading={pending}
      onClick={() =>
        start(async () => {
          const saved = await confirmLink(id, { target, version }).catch(
            () => false,
          );
          show(
            saved
              ? {
                  type: "success",
                  message: sk
                    ? `Objednávka ${target.reference} je uhradená`
                    : `Order ${target.reference} is paid`,
                }
              : {
                  type: "error",
                  message: sk
                    ? "Objednávka sa medzitým zmenila. Obnovte stránku."
                    : "The order has changed. Reload the page.",
                },
          );
        })
      }
    >
      {(sk ? "Priradiť k " : "Link to ") + target.reference}
    </Action>
  );
}

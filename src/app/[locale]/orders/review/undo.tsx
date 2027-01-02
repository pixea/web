"use client";

import { Action } from "@/components/workspace-ui";
import { useTransition } from "react";
import { countsChanged } from "@/components/counts-changed";
import { useToast } from "@/components/toast/toast";
import { useRouter } from "@/i18n/navigation";
import { undo } from "@/shop/production";

/** Takes back an approval and opens the order again. */
export default function Undo({
  id,
  mail,
  sk,
}: {
  id: string;
  mail: string;
  sk: boolean;
}) {
  const router = useRouter();
  const { show } = useToast();
  const [pending, start] = useTransition();
  return (
    <Action
      type="button"
      loading={pending}
      onClick={() =>
        start(async () => {
          if (await undo(id, mail).catch(() => false)) {
            window.dispatchEvent(new Event(countsChanged));
            router.push({ pathname: "/orders/review", query: { order: id } });
          } else {
            show({
              type: "error",
              message: sk
                ? "Zmena sa už nedá vrátiť, e-mail medzitým odišiel."
                : "It’s too late to undo, the email has already left.",
            });
            router.refresh();
          }
        })
      }
    >
      {sk ? "Vrátiť späť" : "Undo"}
    </Action>
  );
}

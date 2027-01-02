"use client";

import { Switch } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { useToast } from "@/components/toast/toast";
import { alertsAction } from "./actions";

export default function Alerts({ email, on }: { email: string; on: boolean }) {
  const t = useTranslations("Alerts");
  const { show } = useToast();
  const [checked, setChecked] = useOptimistic(on);
  const [pending, start] = useTransition();
  return (
    <section id="alerts" className="panel mt-7 scroll-mt-24">
      <label className="flex min-h-11 items-center justify-between gap-4 text-lg font-bold">
        {t("title")}
        <Switch
          size="3"
          checked={checked}
          disabled={pending}
          onCheckedChange={(next) =>
            start(async () => {
              setChecked(next);
              const saved = await alertsAction(next).catch(() => false);
              show(
                saved
                  ? { type: "success", message: t(next ? "on" : "off") }
                  : { type: "error", message: t("failed") },
              );
            })
          }
        />
      </label>
      <p className="mt-1 text-[0.9375rem] text-[var(--muted)] [overflow-wrap:anywhere]">
        {t("text", { email })}
      </p>
    </section>
  );
}

"use client";

import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { Button } from "@radix-ui/themes";
import { useState, useTransition } from "react";
import type { Locales } from "@/i18n/locales";
import type { Payment } from "@/shop/model";
import { money } from "@/shop/copy";
import { staff } from "@/shop/staff-labels";
import { settleOrder } from "@/shop/settlement";

export default function Settlement({
  id,
  method,
  cents,
  locale,
}: {
  id: string;
  method: Payment;
  cents: number;
  locale: Locales;
}) {
  const t = staff[locale];
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <details className="group">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-2 py-2 font-medium text-blue-11 hover:underline">
        {t.confirm}
        <ChevronDownIcon className="size-4 group-open:rotate-180" />
      </summary>
      <Button
        size="3"
        variant="soft"
        className="!h-auto !whitespace-normal py-2"
        loading={pending}
        onClick={() =>
          start(async () => {
            const accepted = await settleOrder(id, method, cents).catch(
              () => false,
            );
            setFailed(!accepted);
          })
        }
      >
        {method === "transfer" ? t.confirmTransfer : t.confirmCollection} ·{" "}
        {money(cents, locale)}
      </Button>
      {failed && (
        <p role="alert" className="mt-2 text-red-12">
          {t.changed}
        </p>
      )}
    </details>
  );
}

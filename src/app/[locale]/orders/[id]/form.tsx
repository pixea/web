"use client";

import { Button } from "@radix-ui/themes";
import { useState, useTransition } from "react";
import type { Locales } from "@/i18n/locales";
import type { Payment } from "@/shop/model";
import { money } from "@/shop/copy";
import { staff } from "../labels";
import { settleOrder } from "../actions";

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
    <details>
      <summary className="cursor-pointer py-2 font-medium text-blue-11">
        {t.confirm}
      </summary>
      <Button
        size="3"
        loading={pending}
        onClick={() =>
          start(async () => {
            const accepted = await settleOrder(id, method, cents).catch(
              () => false
            );
            setFailed(!accepted);
          })
        }
      >
        {method === "transfer" ? t.confirmTransfer : t.confirmCollection} ·{" "}
        {money(cents, locale)}
      </Button>
      {failed && (
        <p role="alert" className="mt-2 text-red-11">
          {t.changed}
        </p>
      )}
    </details>
  );
}

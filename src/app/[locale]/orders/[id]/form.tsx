"use client";

import { Action } from "@/components/workspace-ui";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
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
      <summary className="disclose btn btn-quiet mt-3">
        {t.confirm}
        <ChevronDownIcon className="size-4 group-open:rotate-180" />
      </summary>
      <Action
        kind="main"
        className="mt-3 !h-auto !whitespace-normal py-2"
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
      </Action>
      {failed && (
        <p role="alert" className="mt-2 text-red-12">
          {t.changed}
        </p>
      )}
    </details>
  );
}

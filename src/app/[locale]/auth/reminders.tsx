"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { FieldLabel } from "@/components/field-label";

/** Unticked unless the customer has already agreed. */
export function Reminders({ agreed = false }: { agreed?: boolean }) {
  const t = useTranslations("Reminders");
  const id = useId();
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-left">
      <input
        id={id}
        type="checkbox"
        name="reminders"
        defaultChecked={agreed}
        aria-describedby={id + "-note"}
        className="mt-3 size-5 cursor-pointer accent-[var(--link)]"
      />
      <label
        htmlFor={id}
        className="flex min-h-11 cursor-pointer items-center py-2 font-medium"
      >
        <FieldLabel required={false}>{t("agree")}</FieldLabel>
      </label>
      <p id={id + "-note"} className="col-start-2 text-sm text-[var(--muted)]">
        {t("note")}
      </p>
    </div>
  );
}

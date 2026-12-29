"use client";

import { useLocale } from "next-intl";
import type { ReactNode } from "react";

/** Keep the field name stable for screen readers. Native controls announce required. */
export function FieldLabel({
  children,
  required,
}: {
  children: ReactNode;
  required: boolean;
}) {
  const sk = useLocale() === "sk";
  const status = required
    ? sk
      ? "povinné"
      : "required"
    : sk
      ? "nepovinné"
      : "optional";
  return (
    <span>
      {children}
      <span
        aria-hidden
        data-status={status}
        className="ml-1.5 inline-block text-xs font-normal text-gray-11 after:content-[attr(data-status)]"
      />
    </span>
  );
}

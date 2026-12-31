"use client";

import { FieldLabel } from "@/components/field-label";
import { useId, type ComponentProps } from "react";

export function Field({
  label,
  hint,
  error,
  className,
  ...props
}: ComponentProps<"input"> & {
  label: string;
  hint?: string;
  error?: string;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        <FieldLabel required={!!props.required}>{label}</FieldLabel>
      </label>
      <input
        id={id}
        className={"input " + (className ?? "")}
        aria-invalid={!!error}
        aria-describedby={error || hint ? id + "-note" : undefined}
        {...props}
      />
      {(error || hint) && (
        <p
          id={id + "-note"}
          role={error ? "alert" : undefined}
          className={
            "text-sm " +
            (error ? "font-medium text-[var(--danger)]" : "text-[var(--muted)]")
          }
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

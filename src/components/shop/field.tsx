"use client";

import { FieldLabel } from "@/components/field-label";
import { useTranslations } from "next-intl";
import { useId, useState, type ComponentProps } from "react";

/**
 * Moves to the first field that needs fixing. The browser stops at that one,
 * so every field shows its own message and all of them stay visible.
 */
export function focusFirstInvalid(
  control: HTMLInputElement | HTMLSelectElement,
) {
  if (control.form?.querySelector(":invalid:not(fieldset)") === control)
    control.focus();
}

/** A field that says what is wrong right below it, together with the others. */
export function CheckedField({
  wrong,
  ...props
}: ComponentProps<typeof Field> & {
  /** Shown when the value has the wrong form. */
  wrong?: string;
}) {
  const t = useTranslations("Checkout.errors");
  const [error, setError] = useState<string>();
  return (
    <Field
      {...props}
      error={props.error ?? error}
      onInvalid={(event) => {
        event.preventDefault();
        const { value } = event.currentTarget;
        setError(value.trim() && wrong ? wrong : t("required"));
        focusFirstInvalid(event.currentTarget);
      }}
      onChange={(event) => {
        setError(undefined);
        props.onChange?.(event);
      }}
    />
  );
}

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

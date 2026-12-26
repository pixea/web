"use client";

import { TextField } from "@radix-ui/themes";
import { useId, type ComponentProps } from "react";

export function Field({
  label,
  hint,
  error,
  ...props
}: ComponentProps<typeof TextField.Root> & {
  label: string;
  hint?: string;
  error?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <TextField.Root
        id={id}
        size="3"
        className="h-[3.25rem] text-lg"
        color={error ? "red" : undefined}
        aria-invalid={!!error}
        aria-describedby={error || hint ? id + "-note" : undefined}
        {...props}
      />
      {(error || hint) && (
        <p
          id={id + "-note"}
          className={"text-base " + (error ? "text-red-11" : "text-gray-11")}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

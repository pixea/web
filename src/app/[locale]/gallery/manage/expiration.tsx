"use client";

import { FieldLabel } from "@/components/field-label";
import { TextField } from "@radix-ui/themes";
import { useState } from "react";

export default function Expiration({ sk }: { sk: boolean }) {
  const [duration, setDuration] = useState("90");
  return (
    <fieldset className="min-w-0">
      <legend className="font-medium">
        {sk ? "Platnosť galérie" : "Gallery expires after"}
      </legend>
      <p className="mb-3 text-sm text-gray-11">
        {sk
          ? "Platnosť začína prvým zdieľaním galérie."
          : "The countdown starts when you first share the gallery."}
      </p>
      <div className="flex flex-wrap gap-2">
        {["30", "60", "90", "180", "365", "custom"].map((value) => (
          <label key={value} className="relative cursor-pointer">
            <input
              type="radio"
              name="duration"
              className="peer sr-only"
              value={value}
              checked={duration === value}
              onChange={() => setDuration(value)}
            />
            <span className="block rounded-lg border border-gray-7 px-3 py-2 text-sm font-medium hover:bg-gray-3 peer-checked:border-[var(--accent-9)] peer-checked:bg-[var(--accent-3)] peer-checked:text-[var(--accent-11)] peer-focus-visible:outline">
              {value === "custom"
                ? sk
                  ? "Vlastná"
                  : "Custom"
                : value + (sk ? " dní" : " days")}
            </span>
          </label>
        ))}
      </div>
      {duration === "custom" ? (
        <label className="mt-3 grid max-w-56 gap-1 text-sm">
          <FieldLabel required>
            {sk ? "Počet dní (1 – 365)" : "Number of days (1–365)"}
          </FieldLabel>
          <TextField.Root
            type="number"
            min="1"
            max="365"
            name="days"
            required
          />
        </label>
      ) : (
        <input type="hidden" name="days" value={duration} />
      )}
    </fieldset>
  );
}

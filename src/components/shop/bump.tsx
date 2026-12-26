"use client";

import { useState, type ReactNode } from "react";

/** Nudges its content up or down whenever the value changes. */
export function Bump({ value, children }: { value: number; children?: ReactNode }) {
  const [last, setLast] = useState({ value, change: "" });
  if (value !== last.value)
    setLast({ value, change: value > last.value ? "bump-up" : "bump-down" });
  return (
    // A new key restarts the animation, also on quick repeated clicks.
    <span key={value} className={"inline-block " + last.change}>
      {children ?? value}
    </span>
  );
}

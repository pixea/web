"use client";

import { useState } from "react";

/** A number that nudges up or down whenever it changes. */
export function Bump({ value }: { value: number }) {
  const [last, setLast] = useState({ value, change: "" });
  if (value !== last.value)
    setLast({ value, change: value > last.value ? "bump-up" : "bump-down" });
  return (
    // A new key restarts the animation, also on quick repeated clicks.
    <span key={value} className={"inline-block " + last.change}>
      {value}
    </span>
  );
}

"use client";

import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { contrast, pairs } from "@/components/shop/contrast";
import { useCopy } from "./state";

/** Reads the live colours, so the numbers match the theme on screen. */
export function Contrast() {
  const { t } = useCopy();
  const { resolvedTheme } = useTheme();
  const root = useRef<HTMLUListElement>(null);
  const [ratios, setRatios] = useState<number[]>([]);
  useEffect(() => {
    if (!root.current) return;
    const style = getComputedStyle(root.current);
    const read = (name: string) => style.getPropertyValue("--" + name).trim();
    setRatios(pairs.map(([text, ground]) => contrast(read(text), read(ground))));
  }, [resolvedTheme]);
  return (
    <ul ref={root} className="grid gap-2.5 xs:grid-cols-2 md:grid-cols-3">
      {pairs.map(([text, ground], index) => (
        <li
          key={text + ground}
          className="flex items-baseline justify-between gap-3 rounded-[0.875rem] px-4 py-3 font-semibold shadow-[inset_0_0_0_1px_var(--line)]"
          style={{ color: `var(--${text})`, background: `var(--${ground})` }}
        >
          {t.pairs[index]}
          <span className="text-sm tabular-nums">
            {ratios[index] ? ratios[index].toFixed(1) + " : 1" : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

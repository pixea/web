"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Follows the mouse and eases --px and --py on itself, both from -1 to 1.
 *  Nothing runs while the pointer rests, on touch or with reduced motion. */
export function Tilt({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (
      !element ||
      !matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)")
        .matches
    )
      return;
    const goal = { x: 0, y: 0 };
    const now = { x: 0, y: 0 };
    let frame = 0;
    const draw = () => {
      now.x += (goal.x - now.x) * 0.09;
      now.y += (goal.y - now.y) * 0.09;
      element.style.setProperty("--px", now.x.toFixed(3));
      element.style.setProperty("--py", now.y.toFixed(3));
      const moving =
        Math.abs(goal.x - now.x) + Math.abs(goal.y - now.y) > 0.004;
      frame = moving ? requestAnimationFrame(draw) : 0;
    };
    const aim = (x: number, y: number) => {
      goal.x = Math.max(-1, Math.min(1, x));
      goal.y = Math.max(-1, Math.min(1, y));
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const move = (event: PointerEvent) => {
      const box = element.getBoundingClientRect();
      aim(
        ((event.clientX - box.left) / box.width) * 2 - 1,
        ((event.clientY - box.top) / box.height) * 2 - 1,
      );
    };
    const leave = () => aim(0, 0);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerleave", leave);
    return () => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div ref={ref} className={cn("tilt", className)}>
      {children}
    </div>
  );
}

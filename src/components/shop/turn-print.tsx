"use client";

import {
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
} from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** Where the buttons stop, in degrees. The back of a print is never shown. */
const stops = [-62, -26, 0, 26, 62];
const rest = 1;
const limit = 66;
const clamp = (value: number, max: number) =>
  Math.max(-max, Math.min(max, value));

/** Lets people turn what's inside: drag with a mouse or finger, or use the
 *  buttons. Sets --ry and --rx in degrees, plus --px and --py for the light.
 *  Dragging sideways turns it, dragging up or down on touch scrolls the page. */
export function TurnPrint({ children }: { children: ReactNode }) {
  const t = useTranslations("Product");
  const stage = useRef<HTMLDivElement>(null);
  const turn = useRef<(x: number, y?: number) => void>(undefined);
  const [angle, setAngle] = useState(stops[rest]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const goal = { x: stops[rest], y: 6 };
    const now = { ...goal };
    let frame = 0;
    let from: { x: number; y: number; id: number } | undefined;

    const draw = () => {
      const ease = still.matches ? 1 : 0.16;
      now.x += (goal.x - now.x) * ease;
      now.y += (goal.y - now.y) * ease;
      element.style.setProperty("--ry", now.x.toFixed(2) + "deg");
      element.style.setProperty("--rx", now.y.toFixed(2) + "deg");
      element.style.setProperty("--px", (now.x / 50).toFixed(3));
      element.style.setProperty("--py", (now.y / -30).toFixed(3));
      const moving = Math.abs(goal.x - now.x) + Math.abs(goal.y - now.y) > 0.05;
      frame = moving ? requestAnimationFrame(draw) : 0;
    };
    const aim = (x: number, y = 6) => {
      goal.x = clamp(x, limit);
      goal.y = clamp(y, 24);
      if (!frame) frame = requestAnimationFrame(draw);
    };
    turn.current = aim;

    const down = (event: PointerEvent) => {
      if (event.button || from) return;
      from = {
        x: event.clientX - goal.x / 0.32,
        y: event.clientY + goal.y / 0.16,
        id: event.pointerId,
      };
      element.setPointerCapture(event.pointerId);
      element.dataset.held = "";
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== from?.id) return;
      aim(
        (event.clientX - from.x) * 0.32,
        event.pointerType === "touch" ? 6 : (from.y - event.clientY) * 0.16,
      );
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== from?.id) return;
      from = undefined;
      delete element.dataset.held;
      setAngle(goal.x);
    };
    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", up);
    return () => {
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", up);
      cancelAnimationFrame(frame);
    };
  }, []);

  const left = stops.findLast((stop) => stop < angle - 1);
  const right = stops.find((stop) => stop > angle + 1);
  const go = (stop?: number) => {
    if (stop === undefined) return;
    setAngle(stop);
    turn.current?.(stop);
  };
  // At the end a button stays focusable, so the keyboard doesn't lose its place.
  const button = (label: string, stop: number | undefined, icon: ReactNode) => (
    <button
      type="button"
      aria-label={label}
      aria-disabled={stop === undefined}
      onClick={() => go(stop)}
      className="press turn-button"
    >
      {icon}
    </button>
  );
  return (
    <div className="turn">
      <div ref={stage} className="turn-stage">
        <div className="turn-in">{children}</div>
      </div>
      <div role="group" aria-label={t("turn")} className="turn-controls">
        {button(
          t("turnLeft"),
          left,
          <ArrowUturnLeftIcon aria-hidden className="size-5" />,
        )}
        <span aria-hidden>{t("drag")}</span>
        {button(
          t("turnRight"),
          right,
          <ArrowUturnRightIcon aria-hidden className="size-5" />,
        )}
      </div>
    </div>
  );
}

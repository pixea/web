"use client";

import { useEffect } from "react";

const LIMIT = 110;

/** Pulling the page past its top reveals the logo colours. Safari, and
 *  every iPhone browser built on it, shows them in its own bounce, so nothing
 *  runs there. Chrome on a Mac bounces too, but fills the gap with the plain
 *  background colour, so it gets the same light stand-in as the rest. */
export function PullGradient() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (navigator.vendor.startsWith("Apple")) return;
    // Two bounces at once would fight. Touch keeps its pull to refresh.
    const root = document.documentElement;
    const page = document.querySelector<HTMLElement>(".page-shift");
    if (!page) return;
    if (matchMedia("(hover: hover) and (pointer: fine)").matches)
      root.style.overscrollBehaviorY = "none";
    let pull = 0;
    let shown = 0;
    let frame = 0;
    let start: number | undefined;
    let held = false;

    const draw = () => {
      if (!held) pull *= 0.88;
      shown += (LIMIT * (1 - Math.exp(-pull / 170)) - shown) * 0.28;
      const moving = held || pull > 1 || shown > 0.4;
      page.style.transform = moving
        ? `translate3d(0, ${shown.toFixed(1)}px, 0)`
        : "";
      if (!moving) pull = shown = 0;
      frame = moving ? requestAnimationFrame(draw) : 0;
    };
    const run = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    /** Not while a dialog is open, or something inside the page can scroll. */
    const blocked = (target: EventTarget | null) => {
      if (document.body.hasAttribute("data-scroll-locked")) return true;
      let node = target instanceof Element ? target : null;
      for (; node && node !== document.body; node = node.parentElement)
        if (node.scrollTop > 0 || node.matches("dialog, [role=dialog]"))
          return true;
      return false;
    };

    const wheel = (event: WheelEvent) => {
      if (event.deltaY >= 0) {
        pull = 0;
        return;
      }
      if (window.scrollY !== 0 || event.ctrlKey || blocked(event.target))
        return;
      const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 30 : 1;
      pull = Math.min(pull - event.deltaY * lines, 420);
      run();
    };
    const touchStart = (event: TouchEvent) => {
      start =
        event.touches.length === 1 &&
        window.scrollY === 0 &&
        !blocked(event.target)
          ? event.touches[0].clientY
          : undefined;
    };
    const touchMove = (event: TouchEvent) => {
      if (start === undefined) return;
      const distance = event.touches[0].clientY - start - 12;
      if (window.scrollY !== 0 || event.touches.length > 1) return release();
      if (distance <= 0 && !held) return;
      held = true;
      pull = Math.max(0, distance);
      run();
    };
    const release = () => {
      start = undefined;
      held = false;
    };

    const passive = { passive: true };
    window.addEventListener("wheel", wheel, passive);
    window.addEventListener("touchstart", touchStart, passive);
    window.addEventListener("touchmove", touchMove, passive);
    window.addEventListener("touchend", release, passive);
    window.addEventListener("touchcancel", release, passive);
    return () => {
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("touchstart", touchStart);
      window.removeEventListener("touchmove", touchMove);
      window.removeEventListener("touchend", release);
      window.removeEventListener("touchcancel", release);
      cancelAnimationFrame(frame);
      page.style.transform = "";
      root.style.overscrollBehaviorY = "";
    };
  }, []);
  return <div aria-hidden className="pull-gradient" />;
}

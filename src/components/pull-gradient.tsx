"use client";

import { useEffect } from "react";

const LIMIT = 110;

/** Pulling the page past its top reveals the logo colours. Apple's browsers
 *  bounce by themselves, so nothing runs there. Others get a light stand-in. */
export function PullGradient() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (/Mac|iPhone|iPad|iPod/.test(navigator.platform)) return;
    let pull = 0;
    let shown = 0;
    let frame = 0;
    let start: number | undefined;
    let held = false;

    const draw = () => {
      if (!held) pull *= 0.88;
      shown += (LIMIT * (1 - Math.exp(-pull / 170)) - shown) * 0.28;
      const moving = held || pull > 1 || shown > 0.4;
      document.body.style.transform = moving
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
      document.body.style.transform = "";
    };
  }, []);
  return <div aria-hidden className="pull-gradient" />;
}

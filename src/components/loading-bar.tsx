"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  isLoading,
  resetLoading,
  startLoading,
  subscribeLoading,
} from "@/lib/loading";

/** Quick pages skip the bar. Once down, it stays long enough to be seen. */
const DELAY = 120;
const MINIMUM = 500;

export function LoadingBar() {
  const loading = useSyncExternalStore(
    subscribeLoading,
    isLoading,
    () => false,
  );
  const [down, setDown] = useState(false);

  useEffect(() => {
    if (loading === down) return;
    const timer = setTimeout(() => setDown(loading), loading ? DELAY : MINIMUM);
    return () => clearTimeout(timer);
  }, [loading, down]);

  useEffect(() => {
    // Plain links load a whole new page, so React can't tell us about them.
    const click = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link =
        event.target instanceof Element && event.target.closest("a[href]");
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.origin !== location.origin ||
        link.hasAttribute("download") ||
        (link.target && link.target !== "_self") ||
        link.pathname.startsWith("/api/") ||
        (link.hash &&
          link.pathname + link.search === location.pathname + location.search)
      )
        return;
      startLoading();
    };
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) resetLoading();
    };
    window.addEventListener("click", click);
    window.addEventListener("pageshow", shown);
    return () => {
      window.removeEventListener("click", click);
      window.removeEventListener("pageshow", shown);
    };
  }, []);

  return (
    <div
      aria-hidden
      className="loading-bar"
      data-state={down ? "down" : "up"}
    />
  );
}

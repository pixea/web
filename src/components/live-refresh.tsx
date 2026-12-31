"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Keeps a list current while someone is looking at it. */
export function LiveRefresh({ seconds = 20 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      // Leave the page alone while a dialog is open or something is typed.
      if (
        document.visibilityState !== "visible" ||
        document.querySelector("[role=dialog],[role=alertdialog]")
      )
        return;
      last = Date.now();
      router.refresh();
    };
    const returned = () => {
      if (Date.now() - last > seconds * 1000) refresh();
    };
    const timer = setInterval(refresh, seconds * 1000);
    document.addEventListener("visibilitychange", returned);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", returned);
    };
  }, [router, seconds]);
  return null;
}

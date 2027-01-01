import { uuidV4 } from "@/utils/uuid";

// Counts page changes that are under way, for the bar at the top of the page.
let active = 0;
const listeners = new Set<() => void>();
const change = (by: number) => {
  active += by;
  listeners.forEach((listener) => listener());
};

/** Returns the function that ends it. */
export function startLoading() {
  let done = false;
  change(1);
  return () => {
    if (done) return;
    done = true;
    change(-1);
  };
}

// Full loads, server actions and App Router refreshes do not all send
// Sec-Fetch-Dest: iframe. Keep the studio on this frame, never in a site cookie.
export function orderGallery() {
  const id = window.frameElement?.getAttribute("data-gallery");
  return id && uuidV4.test(id) ? id : undefined;
}

/** Opens an address with a full page load, showing the bar until it's here. */
export function leaveTo(url: string) {
  startLoading();
  const gallery = orderGallery();
  const next = new URL(url, window.location.href);
  if (gallery && next.origin === window.location.origin)
    next.searchParams.set("gallery", gallery);
  window.location.assign(next.href);
}

/** A page brought back by the browser's Back button has nothing left to load. */
export const resetLoading = () => change(-active);
export const isLoading = () => active > 0;
export const subscribeLoading = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

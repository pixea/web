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

/** Opens an address with a full page load, showing the bar until it's here. */
export function leaveTo(url: string) {
  startLoading();
  window.location.assign(url);
}

/** A page brought back by the browser's Back button has nothing left to load. */
export const resetLoading = () => change(-active);
export const isLoading = () => active > 0;
export const subscribeLoading = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** False until the page can react. A button waits, so no tap gets lost. */
export const useReady = () =>
  useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

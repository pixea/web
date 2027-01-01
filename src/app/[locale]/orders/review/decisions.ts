import { useMemo, useSyncExternalStore } from "react";

/** Fine as it is, or what the customer should change. */
export type Decision = true | string;
export type Decisions = Record<string, Decision>;

const fallback = new Map<string, string>();
const listeners = new Set<() => void>();

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return fallback.get(key) ?? null;
  }
}

/** Half-finished decisions stay on this device, so a reload or a phone call
 *  in the middle of a long order loses nothing. */
export function useDecisions(key: string) {
  const saved = useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      window.addEventListener("storage", notify);
      return () => {
        listeners.delete(notify);
        window.removeEventListener("storage", notify);
      };
    },
    () => read(key),
    () => null,
  );
  const decisions = useMemo<Decisions>(() => {
    try {
      const value: unknown = JSON.parse(saved ?? "{}");
      if (!value || typeof value !== "object") return {};
      return Object.fromEntries(
        Object.entries(value).filter(
          ([, decision]) => decision === true || typeof decision === "string",
        ),
      );
    } catch {
      return {};
    }
  }, [saved]);
  function save(next?: Decisions) {
    try {
      if (next) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
    } catch {
      if (next) fallback.set(key, JSON.stringify(next));
      else fallback.delete(key);
    }
    listeners.forEach((notify) => notify());
  }
  return [decisions, save] as const;
}

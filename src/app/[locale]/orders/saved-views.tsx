"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";
import { useState, useSyncExternalStore } from "react";
import { Action, IconAction } from "@/components/workspace-ui";
import { Link } from "@/i18n/navigation";

type View = { name: string; query: Record<string, string> };
const key = "pixea.orderViews";
const changed = "pixea-views";

function subscribe(update: () => void) {
  addEventListener(changed, update);
  addEventListener("storage", update);
  return () => {
    removeEventListener(changed, update);
    removeEventListener("storage", update);
  };
}
function parse(raw: string): View[] {
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

const same = (a: View["query"], b: View["query"]) =>
  new URLSearchParams(Object.entries(a).sort()).toString() ===
  new URLSearchParams(Object.entries(b).sort()).toString();

/** Filters somebody uses often, kept on their device. */
export default function SavedViews({
  query,
  filtered,
  sk,
}: {
  query: Record<string, string>;
  /** Whether the list is narrowed at all. */
  filtered: boolean;
  sk: boolean;
}) {
  const views = parse(
    useSyncExternalStore(
      subscribe,
      () => {
        try {
          return localStorage.getItem(key) ?? "[]";
        } catch {
          return "[]";
        }
      },
      () => "[]",
    ),
  );
  const [naming, setNaming] = useState(false);
  const store = (next: View[]) => {
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      return;
    }
    dispatchEvent(new Event(changed));
  };
  const known = views.some((view) => same(view.query, query));
  if (!views.length && !filtered) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {views.length > 0 && (
        <span className="text-[var(--muted)]">
          {sk ? "Uložené pohľady:" : "Saved views:"}
        </span>
      )}
      {views.map((view, i) => (
        <span key={i} className="inline-flex items-center">
          <Link
            prefetch={false}
            className="text-link"
            aria-current={same(view.query, query) ? "page" : undefined}
            href={{ pathname: "/orders", query: view.query }}
          >
            {view.name}
          </Link>
          <IconAction
            type="button"
            label={(sk ? "Odstrániť pohľad " : "Remove view ") + view.name}
            onClick={() => store(views.filter((_, k) => k !== i))}
          >
            <XMarkIcon aria-hidden className="size-4" />
          </IconAction>
        </span>
      ))}
      {filtered &&
        !known &&
        views.length < 8 &&
        (naming ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const name = String(
                new FormData(event.currentTarget).get("name") ?? "",
              ).trim();
              if (!name) return;
              store([...views, { name, query }]);
              setNaming(false);
            }}
          >
            <input
              className="input !w-48"
              name="name"
              autoFocus
              required
              maxLength={40}
              aria-label={sk ? "Názov pohľadu" : "View name"}
              placeholder={sk ? "Názov pohľadu" : "View name"}
            />
            <Action type="submit">{sk ? "Uložiť" : "Save"}</Action>
          </form>
        ) : (
          <Action type="button" onClick={() => setNaming(true)}>
            {sk ? "Uložiť tento pohľad" : "Save this view"}
          </Action>
        ))}
    </div>
  );
}

"use client";

import { ArrowsUpDownIcon } from "@heroicons/react/24/outline";
import { useLocale } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { IconAction } from "./workspace-ui";

/** Puts a list in order by dragging a handle with a mouse or a finger, or
 *  with the arrow keys. Spread `row(i)` on every item and render `handle(i)`
 *  inside it. `done` runs once, after the item has been let go. */
export function useReorder<T>(
  items: T[],
  change: (items: T[]) => void,
  done?: () => void,
) {
  const sk = useLocale() === "sk";
  const list = useId();
  const [held, setHeld] = useState<number>();
  const from = useRef<number>(undefined);
  const latest = useRef({ items, change, done });
  useEffect(() => {
    latest.current = { items, change, done };
  });
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);

  function move(at: number, to: number) {
    const { items, change } = latest.current;
    if (to < 0 || to >= items.length || to === at) return false;
    const next = [...items];
    next.splice(to, 0, ...next.splice(at, 1));
    // The next pointer event may come before React has rendered.
    latest.current.items = next;
    change(next);
    return true;
  }

  function grab(index: number) {
    let moved = false;
    from.current = index;
    setHeld(index);
    const drag = ({ clientX, clientY }: PointerEvent) => {
      const over = document
        .elementsFromPoint(clientX, clientY)
        .find(
          (node): node is HTMLElement =>
            node instanceof HTMLElement && node.dataset.reorderList === list,
        );
      const to = Number(over?.dataset.reorderIndex);
      if (!over || to === from.current) return;
      if (move(from.current!, to)) {
        moved = true;
        from.current = to;
        setHeld(to);
      }
    };
    const end = () => {
      stop.current?.();
      setHeld(undefined);
      if (moved) latest.current.done?.();
    };
    stop.current?.();
    stop.current = () => {
      removeEventListener("pointermove", drag);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      stop.current = undefined;
    };
    addEventListener("pointermove", drag);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  }

  return {
    row: (index: number) => ({
      "data-reorder-list": list,
      "data-reorder-index": index,
      "data-held": held === index || undefined,
    }),
    handle: (index: number, name?: string) =>
      items.length > 1 && (
        <IconAction
          type="button"
          className="cursor-grab touch-none active:cursor-grabbing"
          label={
            (sk ? "Presunúť" : "Move") +
            (name ? " " + name : "") +
            (sk ? ", ťahaním alebo šípkami" : ", drag or use arrow keys")
          }
          onPointerDown={(event) => {
            if (event.button === 0) grab(index);
          }}
          onKeyDown={(event) => {
            const step = {
              ArrowUp: -1,
              ArrowLeft: -1,
              ArrowDown: 1,
              ArrowRight: 1,
            }[event.key];
            if (!step) return;
            event.preventDefault();
            if (!move(index, index + step)) return;
            latest.current.done?.();
            // Keep hold of the same item, wherever it is now.
            requestAnimationFrame(() =>
              document
                .querySelector<HTMLElement>(
                  `[data-reorder-list="${list}"][data-reorder-index="${index + step}"] [data-reorder-handle]`,
                )
                ?.focus(),
            );
          }}
          data-reorder-handle=""
        >
          <ArrowsUpDownIcon aria-hidden className="size-4" />
        </IconAction>
      ),
  };
}

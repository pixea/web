"use client";

import { useTransition } from "react";
import { useToast } from "@/components/toast/toast";
import { Action } from "@/components/workspace-ui";
import { postponeProblems } from "@/shop/postpone-actions";

const days: Record<number, [string, string]> = {
  1: ["pondelka", "Monday"],
  2: ["utorka", "Tuesday"],
  3: ["stredy", "Wednesday"],
  4: ["štvrtka", "Thursday"],
  5: ["piatka", "Friday"],
  6: ["soboty", "Saturday"],
  7: ["nedele", "Sunday"],
};

/** Puts a problem off until the shop opens tomorrow, or takes it back. */
export default function Postpone({
  keys,
  name,
  day,
  sk,
}: {
  keys: string[];
  name: string;
  /** The weekday it comes back, 0 for tomorrow. Without it, bring it back now. */
  day?: number;
  sk: boolean;
}) {
  const { show } = useToast();
  const [pending, start] = useTransition();
  return (
    <Action
      type="button"
      className={day !== undefined ? "justify-self-end" : undefined}
      disabled={pending}
      onClick={() =>
        start(async () => {
          if (
            !(await postponeProblems(keys, day !== undefined).catch(
              () => false,
            ))
          )
            show({
              type: "error",
              message: sk
                ? "Nepodarilo sa. Skúste to znova."
                : "That didn’t work. Try again.",
            });
        })
      }
    >
      {day === undefined
        ? sk
          ? "Vrátiť"
          : "Bring back"
        : sk
          ? "Odložiť do " + (day ? days[day][0] : "zajtra")
          : "Put off until " + (day ? days[day][1] : "tomorrow")}
      <span className="sr-only"> {name}</span>
    </Action>
  );
}

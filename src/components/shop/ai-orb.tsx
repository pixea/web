import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { brandColors } from "./color-strip";

const ink = [
  [brandColors[0], "28% 30%", "7s"],
  [brandColors[1], "72% 34%", "9s"],
  [brandColors[2], "50% 76%", "11s"],
];

/** The AI as a drop of living ink, which glows and pulses as it thinks. "ready" once there is something to send,
 *  "working" while a request is being handled, "done" with an answer. */
export function AiOrb({
  state,
  className,
}: {
  state: "idle" | "ready" | "working" | "done";
  className?: string;
}) {
  return (
    <span aria-hidden className={cn("orb", className)} data-state={state}>
      <span className="orb-ink">
        <span className="orb-fast">
          {ink.map(([color, at, time]) => (
            <i
              key={color}
              style={{ "--c": color, "--at": at, "--t": time } as CSSProperties}
            />
          ))}
        </span>
      </span>
    </span>
  );
}

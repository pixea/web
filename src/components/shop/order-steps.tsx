import { CheckIcon } from "@heroicons/react/24/solid";
import { cn } from "@/lib/utils";
import { brandColors } from "./color-strip";

export function OrderSteps({
  label,
  steps,
  current,
}: {
  label: string;
  steps: string[];
  /** Zero-based. Pass steps.length once everything is done. */
  current: number;
}) {
  return (
    <nav aria-label={label}>
      <ol className="grid grid-cols-3 gap-2">
        {steps.map((step, index) => (
          <li
            key={step}
            aria-current={index === current ? "step" : undefined}
            className={cn(
              "flex flex-col gap-1.5 text-xs min-[370px]:text-sm leading-tight",
              index === current ? "font-bold" : "text-[var(--muted)]",
            )}
          >
            <span
              aria-hidden
              className="h-1 overflow-hidden rounded-full bg-[var(--line)]"
            >
              <span
                className="block h-full origin-left rounded-full motion-safe:transition-transform motion-safe:duration-500"
                style={{
                  background: brandColors[index % brandColors.length],
                  transform: `scaleX(${index <= current ? 1 : 0})`,
                }}
              />
            </span>
            <span className="flex items-start gap-1">
              {index < current ? (
                <CheckIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              ) : (
                <span>{index + 1}.</span>
              )}
              {step}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

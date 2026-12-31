import { CheckIcon } from "@heroicons/react/24/solid";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { brandColors } from "./color-strip";
import type { Target } from "./steps";

/** Blue, pink, yellow and black, like the inks. Black turns white in the dark. */
const inks = [...brandColors, "var(--ink)"];

/** Opens another page, or goes back within this one. */
export function StepLink({
  to,
  className,
  children,
}: {
  to: Target;
  className?: string;
  children: ReactNode;
}) {
  return typeof to === "function" ? (
    <button type="button" className={className} onClick={to}>
      {children}
    </button>
  ) : (
    <Link href={to} className={className}>
      {children}
    </Link>
  );
}

export function OrderSteps({
  label,
  steps,
  current,
  previous,
}: {
  label: string;
  steps: string[];
  /** Zero-based. Pass steps.length once everything is done. */
  current: number;
  /** Makes the step before this one a link. */
  previous?: Target;
}) {
  return (
    <nav
      aria-label={label}
      className="rounded-[1.25rem] bg-[var(--surface)] px-2 py-3 sm:py-4"
    >
      <ol className="grid grid-cols-4">
        {steps.map((step, index) => {
          const done = index < current;
          const active = index === current;
          const ink = inks[index % inks.length];
          const content = (
            <>
              <span
                aria-hidden
                className={cn(
                  "relative z-[1] grid size-8 shrink-0 place-items-center rounded-full border-[3px] bg-[var(--page)] text-sm font-bold leading-none",
                  index <= current
                    ? "text-[var(--ink)]"
                    : "text-[var(--muted)]",
                )}
                style={{
                  borderColor: index <= current ? ink : "var(--line)",
                  boxShadow: active
                    ? `0 0 0 4px color-mix(in srgb, ${ink} 28%, transparent)`
                    : undefined,
                }}
              >
                {done ? <CheckIcon className="size-4" /> : index + 1}
              </span>
              <span className="text-center">{step}</span>
            </>
          );
          const layout = "flex w-full flex-col items-center gap-1.5";
          return (
            <li
              key={step}
              aria-current={active ? "step" : undefined}
              className={cn(
                "relative text-[0.8125rem] leading-tight min-[370px]:text-sm",
                active ? "font-bold" : "text-[var(--muted)]",
              )}
            >
              {index > 0 && (
                // Joins this circle to the one before it.
                <span
                  aria-hidden
                  className="absolute left-[calc(-50%+1.375rem)] right-[calc(50%+1.375rem)] top-3.5 h-1 overflow-hidden rounded-full bg-[var(--line)]"
                >
                  <span
                    className="block h-full origin-left rounded-full motion-safe:transition-transform motion-safe:duration-500"
                    style={{
                      background: `linear-gradient(90deg, ${inks[(index - 1) % inks.length]}, ${ink})`,
                      transform: `scaleX(${index <= current ? 1 : 0})`,
                    }}
                  />
                </span>
              )}
              {previous && index === current - 1 ? (
                <StepLink
                  to={previous}
                  className={cn(
                    layout,
                    "min-h-11 underline-offset-4 hover:text-[var(--link)] hover:underline",
                  )}
                >
                  {content}
                </StepLink>
              ) : (
                <span className={layout}>{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

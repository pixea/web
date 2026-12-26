import { cn } from "@/lib/utils";

const colors = ["bg-blue-9", "bg-pink-9", "bg-yellow-9"];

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
              "flex flex-col gap-2 text-sm leading-tight xs:text-base",
              index === current ? "font-bold" : "text-gray-11",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "h-1.5 rounded-full",
                index <= current ? colors[index % colors.length] : "bg-gray-5",
              )}
            />
            <span>
              {index + 1}. {step}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

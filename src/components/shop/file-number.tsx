import { cn } from "@/lib/utils";

/** How customers refer to a file in their request. */
export function FileNumber({
  children,
  className,
}: {
  children: number | string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "grid h-7 min-w-7 place-items-center rounded-lg bg-[var(--ink)] px-1.5 text-sm font-bold leading-none tabular-nums text-[var(--page)]",
        className,
      )}
    >
      {children}
    </span>
  );
}

import { cn } from "@/lib/utils";

/** The logo's own colours. Decoration only, never behind text. */
export const brandColors = ["#3269ff", "#f43072", "#ffc640"];

export function ColorStrip({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("grid h-1 w-full grid-cols-4", className)}>
      {brandColors.map((color) => (
        <span key={color} style={{ background: color }} />
      ))}
      <span className="bg-[var(--ink)]" />
    </div>
  );
}

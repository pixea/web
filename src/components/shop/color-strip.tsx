import { cn } from "@/lib/utils";

/** The four colours under the Pixea logo. */
export function ColorStrip({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("grid h-1.5 w-full grid-cols-4", className)}>
      <span className="bg-blue-9" />
      <span className="bg-pink-9" />
      <span className="bg-yellow-9" />
      <span className="bg-gray-12" />
    </div>
  );
}

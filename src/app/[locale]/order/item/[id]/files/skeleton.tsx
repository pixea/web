import { Skeleton } from "@radix-ui/themes";

export default function FilesSkeleton() {
  return (
    <div className="flex flex-col items-center justify-center gap-5 py-12 rounded-3 border border-dashed border-gray-6">
      <Skeleton className="rounded-3 w-44 h-28" />
      <Skeleton className="rounded-3 w-36 h-10" />
      <Skeleton className="rounded-3 w-48 h-4" />
    </div>
  );
}

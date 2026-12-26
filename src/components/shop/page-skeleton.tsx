/** Holds the shape of a screen while it loads. */
export function PageSkeleton() {
  return (
    <div aria-busy className="flex w-full flex-col gap-5">
      <span className="skeleton h-9 w-2/3 max-w-72 rounded-[0.875rem]" />
      <div className="grid gap-x-10 gap-y-5 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <span className="skeleton aspect-[5/4] rounded-[1.25rem]" />
        <div className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((row) => (
            <span key={row} className="skeleton h-14 rounded-[0.875rem]" />
          ))}
        </div>
      </div>
    </div>
  );
}

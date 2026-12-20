import Image from "next/image";
import type { Brand } from "./address";
export function Wordmark({ studio }: { studio: Brand }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-3">
      {studio.logo ? (
        <Image
          unoptimized
          width={192}
          height={56}
          src={studio.logo}
          alt={studio.name}
          className="object-contain object-left w-auto max-w-[190px] h-10"
        />
      ) : (
        <>
          <span
            aria-hidden
            className="grid place-items-center shrink-0 rounded-full size-10 text-white text-xl font-semibold"
            style={{ background: studio.accent }}
          >
            {studio.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="truncate text-xl font-semibold tracking-tight">
            {studio.name}
          </span>
        </>
      )}
    </span>
  );
}

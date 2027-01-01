import type { SVGProps } from "react";
import type { Material } from "./print-3d";

const shapes = {
  // A small stack of prints.
  paper: (
    <>
      <path d="M7.5 4.5h11a1.5 1.5 0 0 1 1.5 1.5v8.5" />
      <rect x="3.5" y="7.5" width="13" height="12" rx="1.5" />
      <path d="m3.5 16.5 3.4-3.4a1.5 1.5 0 0 1 2.1 0l5.6 6.3" />
      <circle cx="12.6" cy="11.4" r="1" />
    </>
  ),
  // Fabric over a wooden frame.
  canvas: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      <path d="M8.5 3.5v17M15.5 3.5v17M3.5 8.5h17M3.5 15.5h17" />
    </>
  ),
  magnet: (
    <>
      <rect x="4" y="4" width="15" height="15" rx="1" />
      <path d="M7 21h13a1 1 0 0 0 1-1V7M4 16l5-5 4 4 2-2 4 4" />
      <circle cx="14" cy="8" r="1" />
    </>
  ),
  // A thick board seen from the side.
  panel: (
    <>
      <path d="M3.5 7 14 3.5v13L3.5 20z" />
      <path d="m14 3.5 6 3v13l-6-3M3.5 20l6 1 10.5-1.5" />
    </>
  ),
};

/** What a product is made of, at a glance. */
export function MaterialIcon({
  material,
  ...props
}: { material: Material } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      {shapes[material]}
    </svg>
  );
}

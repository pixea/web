"use client";
import { usePathname } from "next/navigation";

// The invitation has its own masthead. Keep store navigation out of the photos.
export function StoreNavigation({ children }: { children: React.ReactNode }) {
  return /^\/(en|sk)\/gallery\/[^/]+\/?$/.test(usePathname()) ? null : children;
}

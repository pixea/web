"use client";

import { useLinkStatus } from "next/link";
import {
  useEffect,
  useMemo,
  useTransition,
  type ComponentProps,
  type ReactNode,
} from "react";
import { startLoading } from "@/lib/loading";
import { BaseLink, useBaseRouter } from "./routing";

function useLoading(pending: boolean) {
  useEffect(() => {
    if (pending) return startLoading();
  }, [pending]);
}

function LinkStatus() {
  useLoading(useLinkStatus().pending);
  return null;
}

/** The localized link. It tells the loading bar while its page is on the way. */
export const Link = function Link({
  children,
  onClick,
  ...props
}: ComponentProps<typeof BaseLink> & { children?: ReactNode }) {
  return (
    <BaseLink
      {...props}
      onClick={(event) => {
        onClick?.(event);
        // Next.js ignores a second click on a link to the same section.
        const { hash, href } = event.currentTarget;
        if (hash && href === location.href)
          document.getElementById(hash.slice(1))?.scrollIntoView();
      }}
    >
      {children}
      <LinkStatus />
    </BaseLink>
  );
} as typeof BaseLink;

/** The localized router. Page changes show the loading bar too. */
export function useRouter() {
  const router = useBaseRouter();
  const [pending, start] = useTransition();
  useLoading(pending);
  return useMemo(
    () => ({
      ...router,
      push: (...args: Parameters<typeof router.push>) =>
        start(() => router.push(...args)),
      replace: (...args: Parameters<typeof router.replace>) =>
        start(() => router.replace(...args)),
    }),
    [router],
  );
}

"use client";

import { Container } from "@radix-ui/themes";
import {
  BuildingStorefrontIcon,
  ChartBarIcon,
  ChatBubbleBottomCenterTextIcon,
  DocumentArrowDownIcon,
  EnvelopeIcon,
  ExclamationCircleIcon,
  GiftIcon,
  HomeIcon,
  ShoppingBagIcon,
  Squares2X2Icon,
  UserGroupIcon,
} from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { usePathname } from "@/i18n/routing";
import type { StaffCounts } from "@/shop/staff-counts";

const tabs = [
  ["dashboard", "/dashboard", HomeIcon],
  ["orders", "/orders", ShoppingBagIcon],
  ["attention", "/orders/attention", ExclamationCircleIcon],
  ["messages", "/orders/messages", EnvelopeIcon],
  ["feedback", "/orders/feedback", ChatBubbleBottomCenterTextIcon],
  ["products", "/products", Squares2X2Icon],
  ["users", "/users", UserGroupIcon],
  ["accounting", "/orders/accounting", DocumentArrowDownIcon],
  ["margin", "/margin", ChartBarIcon],
  ["rewards", "/rewards", GiftIcon],
  ["shop", "/shop-details", BuildingStorefrontIcon],
] as const;

const parents: Record<string, string> = {
  "/orders/[id]": "/orders",
  "/orders/transfers": "/orders/attention",
  "/products/[id]": "/products",
  "/users/[id]": "/users",
};

/** Every part of the administration, one click away from any other. */
export function StaffNav({ rewards }: { rewards: boolean }) {
  const t = useTranslations("StaffNav");
  const pathname = usePathname();
  const active = parents[pathname] ?? pathname;
  const shown = tabs.some(([, href]) => href === active);
  const [counts, setCounts] = useState<StaffCounts>({});
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!shown) return;
    let current = true;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/staff/counts");
        if (current && response.ok) setCounts(await response.json());
      } catch {
        // The numbers are only a hint. Try again next time.
      }
    };
    void load();
    const timer = setInterval(load, 30_000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [shown, pathname]);

  useEffect(() => {
    const row = list.current;
    const tab = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && tab)
      row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [active]);

  if (!shown) return null;
  return (
    <nav
      aria-label={t("label")}
      className="border-b border-[var(--line)] px-4 print:hidden"
    >
      <Container className="w-full">
        <ul
          ref={list}
          className="relative -mx-4 flex overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0"
        >
          {tabs.map(([key, href, Icon]) => {
            if (key === "rewards" && !rewards) return null;
            const count =
              key === "attention" || key === "messages" ? counts[key] : 0;
            return (
              <li key={key} className="shrink-0">
                <Link
                  href={href}
                  prefetch={false}
                  aria-current={href === active ? "page" : undefined}
                  className="flex min-h-12 items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-2.5 text-[0.9375rem] font-medium text-[var(--muted)] -outline-offset-2 hover:text-[var(--ink)] aria-[current=page]:border-[var(--link)] aria-[current=page]:font-semibold aria-[current=page]:text-[var(--link)]"
                >
                  <Icon aria-hidden className="size-5 md:hidden" />
                  {t(key)}
                  {!!count && (
                    <span className="count" data-long={count > 99 || undefined}>
                      {count > 99 ? "99+" : count}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </Container>
    </nav>
  );
}

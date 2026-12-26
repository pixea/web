"use client";

import { TabNav } from "@radix-ui/themes";
import { Link, usePathname } from "@/i18n/routing";
import { useCopy } from "./state";

const screens = [
  ["library", "/design"],
  ["home", "/design/home"],
  ["photos", "/design/photos"],
  ["order", "/design/order"],
  ["delivery", "/design/delivery"],
  ["check", "/design/check"],
] as const;

export default function DesignBar() {
  const { t } = useCopy();
  const pathname = usePathname();
  return (
    <div className="mb-6">
      <p className="mb-1 text-sm text-[var(--muted)]">{t.bar}</p>
      <TabNav.Root size="2" className="[--tab-height:2.75rem]" aria-label={t.library.title}>
        {screens.map(([id, href]) => (
          <TabNav.Link key={id} asChild active={pathname === href}>
            <Link href={href}>{t.screens[id]}</Link>
          </TabNav.Link>
        ))}
      </TabNav.Root>
    </div>
  );
}

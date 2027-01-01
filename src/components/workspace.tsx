"use client";

import {
  ArrowLeftEndOnRectangleIcon,
  ArrowLeftIcon,
  Bars3Icon,
  AdjustmentsHorizontalIcon,
  BanknotesIcon,
  ChartBarIcon,
  ChatBubbleBottomCenterTextIcon,
  DocumentArrowDownIcon,
  EnvelopeIcon,
  ExclamationCircleIcon,
  GiftIcon,
  HomeIcon,
  MagnifyingGlassIcon,
  PrinterIcon,
  TruckIcon,
  PhotoIcon,
  ShoppingBagIcon,
  Square3Stack3DIcon,
  Squares2X2Icon,
  SwatchIcon,
  TagIcon,
  UserCircleIcon,
  UserGroupIcon,
} from "@heroicons/react/24/outline";
import { Theme } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import Image from "next/image";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { logoutAction } from "@/app/[locale]/auth/actions";
import themeConfig from "@/app/_themes/config";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "./sheet";
import { LanguageMenu } from "./store-navigation";
import { ThemeSwitch } from "./theme-switch";
import { Link } from "@/i18n/navigation";
import { usePathname } from "@/i18n/routing";
import { countsChanged } from "./counts-changed";
import type { StaffCounts } from "@/shop/staff-counts";

const loadSearch = () => import("./staff-search");
const StaffSearch = dynamic(loadSearch, { ssr: false });

export type Access = { admin: boolean; studio: boolean; rewards: boolean };
type Area = "admin" | "studio";

const account = (tab: "account" | "orders") =>
  ({ pathname: "/auth", query: { tab } }) as const;

const items = {
  dashboard: { href: "/dashboard", icon: HomeIcon },
  orders: { href: "/orders", icon: ShoppingBagIcon },
  attention: { href: "/orders/attention", icon: ExclamationCircleIcon },
  review: { href: "/orders/review", icon: MagnifyingGlassIcon },
  production: { href: "/orders/production", icon: PrinterIcon },
  dispatch: { href: "/orders/dispatch", icon: TruckIcon },
  messages: { href: "/orders/messages", icon: EnvelopeIcon },
  feedback: { href: "/orders/feedback", icon: ChatBubbleBottomCenterTextIcon },
  products: { href: "/products", icon: Squares2X2Icon },
  materials: { href: "/materials", icon: Square3Stack3DIcon },
  users: { href: "/users", icon: UserGroupIcon },
  rewards: { href: "/rewards", icon: GiftIcon },
  settings: { href: "/settings", icon: AdjustmentsHorizontalIcon },
  payments: { href: "/orders/payments", icon: BanknotesIcon },
  accounting: { href: "/orders/accounting", icon: DocumentArrowDownIcon },
  margin: { href: "/margin", icon: ChartBarIcon },
  galleries: { href: "/gallery/manage", icon: PhotoIcon },
  clients: { href: "/studio/clients", icon: UserGroupIcon },
  prices: { href: "/studio/prices", icon: TagIcon },
  brand: { href: "/studio/brand", icon: SwatchIcon },
  purchases: { href: account("orders"), icon: ShoppingBagIcon },
  account: { href: account("account"), icon: UserCircleIcon },
} as const;
type Item = keyof typeof items;

const groups: Record<Area, { title?: string; items: Item[] }[]> = {
  admin: [
    { items: ["dashboard", "attention"] },
    {
      title: "work",
      items: [
        "orders",
        "review",
        "production",
        "dispatch",
        "messages",
        "feedback",
      ],
    },
    { title: "store", items: ["products", "materials", "users", "rewards"] },
    { title: "finance", items: ["payments", "accounting", "margin"] },
  ],
  studio: [
    { items: ["galleries", "clients", "purchases"] },
    { title: "own", items: ["prices", "brand"] },
  ],
};
/** One thumb away on a phone. Everything else is in the menu. */
const quick: Record<Area, Item[]> = {
  admin: ["dashboard", "orders", "attention", "messages"],
  studio: ["galleries", "clients", "purchases", "account"],
};
/** A step of the work on an order has a colour of its own. */
const steps: Partial<Record<Item, string>> = {
  review: "bg-[var(--action)] text-[var(--on-action)]",
  production: "bg-[var(--brand-pink)] text-white",
  dispatch: "bg-[var(--brand-yellow)] text-black",
};
const home = { admin: "/dashboard", studio: "/gallery/manage" } as const;

/** Pages without their own place in the menu. */
const parents: Record<string, Item> = {
  "/orders/[id]": "orders",
  "/orders/transfers": "payments",
  "/products/[id]": "products",
  "/users/[id]": "users",
  "/gallery/manage/[id]": "galleries",
};

function itemAt(pathname: string) {
  return (
    parents[pathname] ??
    (Object.keys(items) as Item[]).find((key) => items[key].href === pathname)
  );
}

/** Which workspace a page belongs to for this person. Everything else, and
 *  every page for everyone else, is the public shop. */
function areaOf(pathname: string, { admin, studio }: Access): Area | undefined {
  if (pathname === "/auth" || pathname === "/changelog")
    return admin ? "admin" : studio ? "studio" : undefined;
  const item = itemAt(pathname);
  if (!item) return;
  if (groups.studio.some(({ items }) => items.includes(item)))
    return studio ? "studio" : undefined;
  return admin ? "admin" : undefined;
}

function useCounts(area?: Area) {
  const pathname = usePathname();
  const [counts, setCounts] = useState<StaffCounts>({});
  useEffect(() => {
    if (area !== "admin") return;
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
    // Sent by a page that has just finished a piece of work.
    window.addEventListener(countsChanged, load);
    return () => {
      current = false;
      clearInterval(timer);
      window.removeEventListener(countsChanged, load);
    };
  }, [area, pathname]);
  return counts;
}

/** Only problems get a red badge, so nothing else competes with them. Work
 *  that is simply waiting is a quiet number. */
function Count({
  name,
  counts,
  className = "",
}: {
  name: Item;
  counts: StaffCounts;
  className?: string;
}) {
  const value =
    name === "attention" ||
    name === "review" ||
    name === "production" ||
    name === "dispatch" ||
    name === "materials" ||
    name === "messages" ||
    name === "feedback"
      ? counts[name]
      : 0;
  if (!value) return null;
  return (
    <span
      className={
        "min-w-6 rounded-full px-1.5 text-center text-sm leading-6 tabular-nums " +
        (name === "attention"
          ? "bg-[var(--danger)] font-bold text-[var(--page)] "
          : "font-semibold text-[var(--muted)] ") +
        className
      }
    >
      {value > 99 ? "99+" : value}
    </span>
  );
}

/** Ctrl K or ⌘ K opens the search from every admin page. */
function useSearch(area?: Area) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (area !== "admin") return;
    const press = (event: KeyboardEvent) => {
      if (
        !(event.ctrlKey || event.metaKey) ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== "k"
      )
        return;
      event.preventDefault();
      setOpen((open) => !open);
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [area]);
  return [open && area === "admin", setOpen] as const;
}

type MenuProps = {
  area: Area;
  access: Access;
  active?: Item;
  counts: StaffCounts;
  version?: string;
  onNavigate?: () => void;
};

const row =
  "flex min-h-10 items-center gap-3 rounded-[0.625rem] px-3 font-medium hover:bg-[var(--surface)] aria-[current=page]:bg-[var(--tint)] aria-[current=page]:font-semibold aria-[current=page]:text-[var(--link)] [@media(pointer:coarse)]:min-h-11";

function Menu({
  area,
  access,
  active,
  counts,
  version,
  onNavigate,
}: MenuProps) {
  const pathname = usePathname();
  const t = useTranslations("Workspace");
  const other: Area = area === "admin" ? "studio" : "admin";
  const entry = (key: Item) => {
    const { href, icon: Icon } = items[key];
    return (
      <li key={key}>
        <Link
          href={href}
          prefetch={false}
          onClick={onNavigate}
          aria-current={key === active ? "page" : undefined}
          className={row}
        >
          {steps[key] ? (
            <span
              className={
                "grid size-5 shrink-0 place-items-center rounded-md " +
                steps[key]
              }
            >
              <Icon aria-hidden className="size-3.5 stroke-2" />
            </span>
          ) : (
            <Icon aria-hidden className="size-5 shrink-0" />
          )}
          <span className="min-w-0 flex-1">{t(key)}</span>
          <Count name={key} counts={counts} />
        </Link>
      </li>
    );
  };
  return (
    <>
      <nav aria-label={t(area)} className="flex-1 pb-4">
        {groups[area].map(({ title, items: keys }, index) => (
          <div key={index}>
            {title && (
              <p className="mb-1 mt-3 px-3 text-sm font-semibold text-[var(--muted)]">
                {t(title)}
              </p>
            )}
            <ul>
              {keys.map((key) =>
                key === "rewards" && !access.rewards ? null : entry(key),
              )}
            </ul>
          </div>
        ))}
      </nav>
      <div className="grid gap-1 border-t border-[var(--line)] pt-3 lg:sticky lg:bottom-0 lg:bg-inherit lg:pb-3">
        <ul>
          {access[other] && (
            <li>
              <Link
                href={home[other]}
                prefetch={false}
                onClick={onNavigate}
                className={row}
              >
                {other === "studio" ? (
                  <PhotoIcon aria-hidden className="size-5 shrink-0" />
                ) : (
                  <HomeIcon aria-hidden className="size-5 shrink-0" />
                )}
                {t(other)}
              </Link>
            </li>
          )}
          {area === "admin" && entry("settings")}
          {entry("account")}
          <li>
            <form action={logoutAction}>
              <button
                type="submit"
                onClick={onNavigate}
                className={row + " w-full text-left"}
              >
                <ArrowLeftEndOnRectangleIcon
                  aria-hidden
                  className="size-5 shrink-0"
                />
                {t("logout")}
              </button>
            </form>
          </li>
        </ul>
        <div className="flex items-center justify-between gap-2">
          <LanguageMenu products={[]} />
          <ThemeSwitch compact />
        </div>
        <Link
          href="/"
          onClick={onNavigate}
          className="mt-1 flex min-h-11 items-center gap-3 rounded-[0.625rem] border border-[var(--line)] bg-[var(--page)] px-3 font-semibold hover:bg-[var(--surface)]"
        >
          <ArrowLeftIcon aria-hidden className="size-5 shrink-0" />
          {t("back")}
        </Link>
        {version && (
          <Link
            href="/changelog"
            prefetch={false}
            onClick={onNavigate}
            aria-current={pathname === "/changelog" ? "page" : undefined}
            className="flex min-h-8 items-center px-3 text-[0.8125rem] text-[var(--muted)] hover:underline aria-[current=page]:font-semibold aria-[current=page]:text-[var(--link)] [@media(pointer:coarse)]:min-h-11"
          >
            {t("version", { version })}
          </Link>
        )}
      </div>
    </>
  );
}

function Brand({ area }: { area: Area }) {
  const t = useTranslations("Workspace");
  return (
    <Link
      href={home[area]}
      prefetch={false}
      className="flex min-h-11 min-w-0 items-center gap-2.5"
    >
      <Image
        src="/brand/logo-light.svg"
        alt="Pixea"
        width={78}
        height={30}
        className="block shrink-0 dark:hidden"
      />
      <Image
        src="/brand/logo-dark.svg"
        alt="Pixea"
        width={78}
        height={30}
        className="hidden shrink-0 dark:block"
      />
      <span className="border-l border-[var(--edge)] pl-2.5 text-[0.8125rem] font-medium leading-tight tracking-wide text-[var(--muted)]">
        {area === "admin" ? "Admin" : t(area)}
      </span>
    </Link>
  );
}

function PhoneMenu(props: MenuProps) {
  const t = useTranslations("Workspace");
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label={t("menu")}
        className="grid size-11 shrink-0 place-items-center rounded-[0.875rem] bg-[var(--surface)]"
      >
        <Bars3Icon aria-hidden className="size-6" />
      </SheetTrigger>
      <SheetContent
        closeLabel={t("close")}
        aria-describedby={undefined}
        className="!w-full text-[var(--ink)] xs:!w-96"
      >
        <Theme
          {...themeConfig}
          hasBackground={false}
          className="shop flex !min-h-full flex-col"
        >
          <SheetTitle className="mb-4 px-3 text-2xl font-semibold">
            {t(props.area)}
          </SheetTitle>
          <Menu {...props} onNavigate={() => setOpen(false)} />
        </Theme>
      </SheetContent>
    </Sheet>
  );
}

/** The shop and the two workspaces share one page, so moving between them
 *  never reloads what is on screen. Only the navigation around it changes. */
export function Workspace({
  access,
  version,
  header,
  footer,
  children,
}: {
  access: Access;
  version?: string;
  header: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("Workspace");
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");
  const area = areaOf(pathname, access);
  const counts = useCounts(area);
  const [searching, setSearching] = useSearch(area);
  const active =
    pathname === "/auth"
      ? area === "studio" && tab !== "account" && tab !== "mcp"
        ? "purchases"
        : "account"
      : itemAt(pathname);
  const menu = area && { area, access, active, counts, version };
  return (
    <div className="page-shift" data-workspace={area}>
      {menu ? (
        <>
          <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-[var(--line)] bg-[color-mix(in_srgb,var(--surface)_45%,var(--page))] px-3 pt-4 lg:flex print:!hidden">
            <div className="mb-3 px-3">
              <Brand area={menu.area} />
            </div>
            {menu.area === "admin" && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-keyshortcuts="Control+K Meta+K"
                onPointerEnter={() => void loadSearch()}
                onClick={() => setSearching(true)}
                className="mb-3 flex min-h-11 items-center gap-2.5 rounded-xl border border-[var(--edge)] bg-[var(--page)] px-3 text-left text-[var(--muted)] hover:border-[var(--ink)]"
              >
                <MagnifyingGlassIcon aria-hidden className="size-5 shrink-0" />
                <span className="flex-1">{t("search")}</span>
                <kbd className="font-sans text-[0.8125rem]">Ctrl K</kbd>
              </button>
            )}
            <Menu {...menu} />
          </aside>
          <header className="sticky top-0 z-10 flex h-[3.75rem] items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--page)] px-4 lg:hidden print:hidden">
            <Brand area={menu.area} />
            <div className="flex gap-2">
              {menu.area === "admin" && (
                <button
                  type="button"
                  aria-label={t("search")}
                  aria-haspopup="dialog"
                  onClick={() => setSearching(true)}
                  className="grid size-11 shrink-0 place-items-center rounded-[0.875rem] bg-[var(--surface)]"
                >
                  <MagnifyingGlassIcon aria-hidden className="size-6" />
                </button>
              )}
              <PhoneMenu {...menu} />
            </div>
          </header>
          {searching && (
            <StaffSearch
              pages={groups.admin
                .flatMap(({ items }) => items)
                .concat("settings", "account")
                .filter((key) => key !== "rewards" || access.rewards)
                .map((key) => ({
                  key,
                  href: items[key].href,
                  label: t(key),
                }))}
              close={() => setSearching(false)}
            />
          )}
        </>
      ) : (
        header
      )}
      {children}
      {menu ? (
        <nav
          aria-label={t("quick")}
          className="sticky bottom-0 z-10 border-t border-[var(--line)] bg-[var(--page)] pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
        >
          <ul className="mx-auto flex max-w-xl">
            {quick[menu.area].map((key) => {
              const { href, icon: Icon } = items[key];
              return (
                <li key={key} className="min-w-0 flex-1">
                  <Link
                    href={href}
                    prefetch={false}
                    aria-current={key === active ? "page" : undefined}
                    className="flex min-h-[3.75rem] flex-col items-center justify-center gap-0.5 text-[0.8125rem] font-medium leading-tight text-[var(--muted)] -outline-offset-2 aria-[current=page]:font-semibold aria-[current=page]:text-[var(--link)]"
                  >
                    <span className="relative">
                      <Icon aria-hidden className="size-6" />
                      <span className="absolute -top-2 left-4 origin-left scale-[0.85]">
                        <Count
                          name={key}
                          counts={counts}
                          className={
                            key === "attention" ? "" : "bg-[var(--surface)]"
                          }
                        />
                      </span>
                    </span>
                    {t(key)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : (
        footer
      )}
    </div>
  );
}

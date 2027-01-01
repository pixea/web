import {
  HomeIcon,
  PhotoIcon,
  ShoppingBagIcon,
  UserIcon,
} from "@heroicons/react/24/outline";
import type { Session } from "next-auth";
import { can } from "@/lib/acl";

const items = [
  {
    name: "accountItems.dashboard",
    icon: HomeIcon,
    href: "/dashboard",
    permission: "backOffice",
  },
  {
    name: "accountItems.studio",
    icon: PhotoIcon,
    href: "/gallery/manage",
    permission: "manageGalleries",
  },
  {
    name: "accountItems.orders",
    icon: ShoppingBagIcon,
    href: { pathname: "/auth", query: { tab: "orders" } },
  },
  {
    name: "accountItems.account",
    icon: UserIcon,
    href: { pathname: "/auth", query: { tab: "account" } },
  },
] as const;

/** Workspaces have their own menu, so the shop only links to their start. */
export default function useAccountItems(session: Session | null | undefined) {
  return items.filter(
    (item) => !("permission" in item) || can(session?.user, item.permission),
  );
}

import {
  HomeIcon,
  PhotoIcon,
  ShoppingBagIcon,
  UserIcon,
} from "@heroicons/react/24/outline";
import type { AccountRole } from "@/components/account-role";

const items = [
  {
    name: "accountItems.dashboard",
    icon: HomeIcon,
    href: "/dashboard",
    role: "admin",
  },
  {
    name: "accountItems.studio",
    icon: PhotoIcon,
    href: "/gallery/manage",
    role: "photographer",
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
export default function useAccountItems(roles: AccountRole[]) {
  return items.filter((item) => !("role" in item) || roles.includes(item.role));
}

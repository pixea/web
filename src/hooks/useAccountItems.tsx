import { can } from "@/lib/acl";
import {
  UserIcon,
  CameraIcon,
  ShoppingBagIcon,
  Squares2X2Icon,
  UserGroupIcon,
  BuildingStorefrontIcon,
} from "@heroicons/react/24/outline";
import type { Session } from "next-auth";

const account = {
  name: "accountItems.account",
  icon: UserIcon,
  href: { pathname: "/auth", query: { tab: "account" } },
} as const;

const orders = {
  name: "accountItems.orders",
  icon: ShoppingBagIcon,
  href: { pathname: "/auth", query: { tab: "orders" } },
} as const;

const shop = [
  { name: "accountItems.orders", icon: ShoppingBagIcon, href: "/orders" },
  { name: "accountItems.products", icon: Squares2X2Icon, href: "/products" },
  { name: "accountItems.users", icon: UserGroupIcon, href: "/users" },
  {
    name: "accountItems.shop",
    icon: BuildingStorefrontIcon,
    href: "/shop-details",
  },
] as const;

export default function useAccountItems(session?: Session | null) {
  const galleries = {
    name: "accountItems.galleries",
    icon: CameraIcon,
    href: "/gallery/manage",
  } as const;
  return [
    account,
    ...(can(session?.user, "manageGalleries") ? [galleries] : []),
    ...(can(session?.user, "backOffice") ? shop : [orders]),
  ];
}

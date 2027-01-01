"use client";

import { Link } from "@/i18n/navigation";
import {
  ArrowLeftEndOnRectangleIcon,
  ChevronDownIcon,
  UserCircleIcon,
} from "@heroicons/react/24/outline";
import { UserCircleIcon as UserCircleSolidIcon } from "@heroicons/react/24/solid";
import { DropdownMenu } from "@radix-ui/themes";
import { Session } from "next-auth";
import { useTranslations } from "next-intl";
import { logoutAction } from "@/app/[locale]/auth/actions";
import { RoleBadges, type AccountRole } from "@/components/account-role";
import useAccountItems from "@/hooks/useAccountItems";
import useAuthUrl from "@/hooks/useAuthUrl";

const Personalized = ({
  session,
  role,
  compact = false,
}: {
  session?: Session | null;
  role: AccountRole[];
  compact?: boolean;
}) => {
  const t = useTranslations("Header");
  const items = useAccountItems(session);
  const authUrl = useAuthUrl();
  const labelClass = compact ? "sr-only" : "hidden lg:inline";

  if (!session) {
    return (
      <Link
        href={authUrl}
        aria-label={t("login")}
        className={`nav-item ${compact ? "max-[439px]:!px-2 max-[419px]:!px-1.5" : ""}`}
        data-signed-in="false"
      >
        <UserCircleIcon className="size-5" aria-hidden />
        <span className={labelClass}>{t("login")}</span>
      </Link>
    );
  }

  const name = session.user.name?.trim();
  const email = session.user.email?.trim();
  const identity = name || email || t("accountItems.account");

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger>
        <button
          type="button"
          aria-label={`${t("accountItems.account")}: ${identity}`}
          className={`group/account nav-item ${compact ? "max-[439px]:!px-2 max-[419px]:!gap-1 max-[419px]:!px-1.5" : ""}`}
          data-signed-in="true"
        >
          <UserCircleSolidIcon className="size-5" aria-hidden />
          <span className={labelClass}>{t("accountItems.account")}</span>
          <ChevronDownIcon
            aria-hidden
            className={`size-4 motion-safe:transition-transform group-data-[state=open]/account:rotate-180 ${compact ? "max-[419px]:hidden" : ""}`}
          />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        align="end"
        size="2"
        className="min-w-64 max-w-[min(20rem,calc(100vw-1.5rem))]"
      >
        <DropdownMenu.Label className="max-w-[min(18rem,calc(100vw-3.5rem))] !flex !h-auto !flex-col !items-stretch !gap-0.5 !whitespace-normal !py-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            {t("signedIn")}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 text-base font-semibold text-[var(--ink)] [overflow-wrap:anywhere]">
              {identity}
            </span>
            <RoleBadges roles={role} />
          </span>
          {name && email && (
            <span className="truncate text-sm font-normal text-[var(--muted)]">
              {email}
            </span>
          )}
        </DropdownMenu.Label>
        <DropdownMenu.Separator />
        {items.map((item) => (
          <DropdownMenu.Item
            key={item.name}
            asChild
            className="!h-11 !text-base"
          >
            <Link href={item.href}>
              <item.icon className="size-4" aria-hidden /> {t(item.name)}
            </Link>
          </DropdownMenu.Item>
        ))}

        <DropdownMenu.Separator />

        <form action={logoutAction}>
          <DropdownMenu.Item
            color="red"
            className="!h-11 w-full !text-base"
            asChild
          >
            <button type="submit">
              <ArrowLeftEndOnRectangleIcon className="size-4" aria-hidden />{" "}
              {t("logout")}
            </button>
          </DropdownMenu.Item>
        </form>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
};

export default Personalized;

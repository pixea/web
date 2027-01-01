"use client";

import * as Collapsible from "@radix-ui/react-collapsible";
import { ChevronDownIcon, UserCircleIcon } from "@heroicons/react/24/solid";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { logoutAction } from "@/app/[locale]/auth/actions";

import { Link } from "@/i18n/navigation";
import { ArrowLeftEndOnRectangleIcon } from "@heroicons/react/24/outline";
import { RoleBadges, type AccountRole } from "@/components/account-role";
import useAccountItems from "@/hooks/useAccountItems";
import { Session } from "next-auth";

const MobileAccountMenu = ({
  onInteraction,
  session,
  role,
}: {
  onInteraction: () => void;
  session: Session;
  role: AccountRole[];
}) => {
  const t = useTranslations("Header");
  const [open, setOpen] = useState(true);
  const items = useAccountItems(session);
  const name = session.user.name?.trim();
  const email = session.user.email?.trim();
  const identity = name || email || t("accountItems.account");

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen}>
      <Collapsible.Trigger className="flex min-h-11 w-full items-center gap-3 rounded-[0.875rem] bg-[var(--tint)] px-3 py-2 text-left text-[var(--link)]">
        <UserCircleIcon className="size-7 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold uppercase tracking-wide">
            {t("signedIn")}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 font-semibold text-[var(--ink)] [overflow-wrap:anywhere]">
              {identity}
            </span>
            <RoleBadges roles={role} />
          </span>
          {name && email && (
            <span className="block break-all text-sm font-normal text-[var(--muted)]">
              {email}
            </span>
          )}
        </span>
        <ChevronDownIcon
          aria-hidden
          className={`size-5 shrink-0 motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
        />
      </Collapsible.Trigger>

      <Collapsible.Content>
        <ul className="mt-2 flex flex-col">
          {items.map((subItem) => (
            <li key={subItem.name}>
              <Link
                href={subItem.href}
                onClick={onInteraction}
                className="flex min-h-11 items-center gap-2.5 rounded-[0.875rem] px-3 font-medium hover:bg-[var(--surface)]"
              >
                {subItem.icon ? (
                  <subItem.icon className="size-5 text-[var(--link)]" aria-hidden />
                ) : null}
                {t(subItem.name)}
              </Link>
            </li>
          ))}
          <li>
            <form action={logoutAction}>
              <button
                type="submit"
                onClick={onInteraction}
                className="flex min-h-11 w-full items-center gap-2.5 rounded-[0.875rem] px-3 font-medium text-[var(--danger)] hover:bg-[var(--danger-tint)]"
              >
                <ArrowLeftEndOnRectangleIcon className="size-5" aria-hidden />
                {t("logout")}
              </button>
            </form>
          </li>
        </ul>
      </Collapsible.Content>
    </Collapsible.Root>
  );
};

export default MobileAccountMenu;

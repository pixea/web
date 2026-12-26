"use client";

import * as Collapsible from "@radix-ui/react-collapsible";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  UserCircleIcon,
} from "@heroicons/react/24/solid";
import { Button, Flex, Separator, Text } from "@radix-ui/themes";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { logoutAction } from "@/app/[locale]/auth/actions";

import { Link } from "@/i18n/navigation";
import { ArrowLeftEndOnRectangleIcon } from "@heroicons/react/24/outline";
import useAccountItems from "@/hooks/useAccountItems";
import { Session } from "next-auth";

const MobileAccountMenu = ({
  onInteraction,
  session,
}: {
  onInteraction: () => void;
  session?: Session | null;
}) => {
  const t = useTranslations("Header");
  const [open, setOpen] = useState(false);

  const items = useAccountItems(session);

  const name = session?.user?.name;
  const role = session?.user.role;

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen}>
      <Collapsible.Trigger asChild>
        <Button
          variant="solid"
          size="4"
          color={role === "admin" ? "yellow" : "pink"}
          className="gap-1.5 w-full"
        >
          <UserCircleIcon className="size-6" />
          <Text size="4" className="font-semibold truncate">
            {name || t("manageAccount")}
          </Text>
          {open ? (
            <ChevronUpIcon className="size-5" />
          ) : (
            <ChevronDownIcon className="size-5" />
          )}
        </Button>
      </Collapsible.Trigger>

      <Collapsible.Content className="ring-1 ring-gray-6 rounded-3">
        <Flex direction="column" className="mt-2 py-4 p-2" asChild>
          <ul className="gap-4 mx-2">
            {items.map((subItem) => (
              <li key={subItem.name}>
                <Button
                  variant="ghost"
                  color="gray"
                  highContrast
                  className="py-2 w-full justify-start"
                  asChild
                >
                  <Link
                    href={subItem.href}
                    onClick={onInteraction}
                    className="gap-1.5"
                  >
                    {subItem.icon ? (
                      <subItem.icon className="size-4" aria-hidden />
                    ) : null}{" "}
                    <Text size="4">{t(subItem.name)}</Text>
                  </Link>
                </Button>
              </li>
            ))}

            <li aria-hidden>
              <Separator orientation="horizontal" className="w-full" />
            </li>

            <li>
              <form action={logoutAction}>
                <Button
                  variant="ghost"
                  color="red"
                  className="py-2 w-full justify-start gap-1.5"
                  onClick={onInteraction}
                  type="submit"
                >
                  <ArrowLeftEndOnRectangleIcon className="size-4" aria-hidden />
                  <Text size="4">{t("logout")}</Text>
                </Button>
              </form>
            </li>
          </ul>
        </Flex>
      </Collapsible.Content>
    </Collapsible.Root>
  );
};

export default MobileAccountMenu;

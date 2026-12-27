import { Link } from "@/i18n/navigation";
import { ArrowLeftEndOnRectangleIcon } from "@heroicons/react/24/outline";
import { UserCircleIcon } from "@heroicons/react/24/solid";
import { Button, DropdownMenu, Tooltip } from "@radix-ui/themes";
import { Session } from "next-auth";
import { useTranslations } from "next-intl";
import { logoutAction } from "@/app/[locale]/auth/actions";
import useAccountItems from "@/hooks/useAccountItems";
import useAuthUrl from "@/hooks/useAuthUrl";

const Personalized = ({ session }: { session?: Session | null }) => {
  const t = useTranslations("Header");
  const items = useAccountItems(session);
  const authUrl = useAuthUrl();

  const name = session?.user?.name;
  const firstLetter = name ? Array.from(name)[0].toUpperCase() : undefined;
  const role = session?.user.role;

  const accountButton = (
    <Tooltip content={t("login")}>
      <Button
        variant="ghost"
        color="gray"
        size="3"
        radius="full"
        className="!m-0 !h-11 !gap-1.5 !px-2.5 font-medium text-[var(--ink)]"
        asChild
      >
        <Link href={authUrl} aria-label={t("login")}>
          <UserCircleIcon className="size-5" />
          <span aria-hidden className="hidden lg:inline">
            {t("accountItems.account")}
          </span>
        </Link>
      </Button>
    </Tooltip>
  );

  const accountDropdown = (
    <DropdownMenu.Root>
      <Tooltip content={t("manageAccount")}>
        <DropdownMenu.Trigger className="!size-11 !p-0">
          <Button
            aria-label={t("manageAccount")}
            variant="solid"
            color={role === "admin" ? "yellow" : "pink"}
            size="3"
            radius="full"
          >
            {firstLetter ? (
              firstLetter
            ) : (
              <UserCircleIcon className="size-5 shrink-0" />
            )}
          </Button>
        </DropdownMenu.Trigger>
      </Tooltip>
      <DropdownMenu.Content>
        {items.map((item) => (
          <DropdownMenu.Item key={item.name} asChild>
            <Link href={item.href}>
              <item.icon className="size-4" aria-hidden /> {t(item.name)}
            </Link>
          </DropdownMenu.Item>
        ))}

        <DropdownMenu.Separator />

        <form action={logoutAction}>
          <DropdownMenu.Item color="red" className="w-full" asChild>
            <button type="submit">
              <ArrowLeftEndOnRectangleIcon className="size-4" /> {t("logout")}
            </button>
          </DropdownMenu.Item>
        </form>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );

  return session ? accountDropdown : accountButton;
};

export default Personalized;

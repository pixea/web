import { Link } from "@/i18n/navigation";
import { ArrowLeftEndOnRectangleIcon } from "@heroicons/react/24/outline";
import { UserCircleIcon } from "@heroicons/react/24/solid";
import { DropdownMenu, Tooltip } from "@radix-ui/themes";
import { Session } from "next-auth";
import { useTranslations } from "next-intl";
import { logoutAction } from "@/app/[locale]/auth/actions";
import useAccountItems from "@/hooks/useAccountItems";
import useAuthUrl from "@/hooks/useAuthUrl";

const Personalized = ({ session }: { session?: Session | null }) => {
  const t = useTranslations("Header");
  const items = useAccountItems(session);
  const authUrl = useAuthUrl();

  const accountLabel = (
    <>
      <UserCircleIcon className="size-5" aria-hidden />
      <span aria-hidden className="hidden lg:inline">
        {t("accountItems.account")}
      </span>
    </>
  );

  const accountButton = (
    <Tooltip content={t("login")}>
      <Link href={authUrl} aria-label={t("login")} className="nav-item">
        {accountLabel}
      </Link>
    </Tooltip>
  );

  const accountDropdown = (
    <DropdownMenu.Root>
      <Tooltip content={t("manageAccount")}>
        <DropdownMenu.Trigger>
          <button
            type="button"
            aria-label={t("manageAccount")}
            className="nav-item"
          >
            {accountLabel}
          </button>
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

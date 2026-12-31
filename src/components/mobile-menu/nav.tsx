import Image from "next/image";
import { useTranslations } from "next-intl";
import type { NavigationProps } from "@/app/[locale]/header";
import { Link } from "@/i18n/navigation";
import Personalized from "../desktop-menu/personalized";
import { DashboardLink, LanguageMenu, OrderLink } from "../store-navigation";
import MobileMenu from "./menu";

export default function MobileNavigation(props: NavigationProps) {
  const t = useTranslations("Header");
  return (
    <div className="flex items-center justify-between gap-2 md:hidden">
      <Link
        href="/"
        aria-label={t("home")}
        className="flex min-h-11 shrink-0 items-center"
      >
        <Image
          src="/brand/icon-light.svg"
          alt="Pixea"
          width={32}
          height={40}
          className="block dark:hidden"
        />
        <Image
          src="/brand/icon-dark.svg"
          alt="Pixea"
          width={32}
          height={40}
          className="hidden dark:block"
        />
      </Link>
      <div className="flex items-center gap-2 max-[419px]:gap-1">
        <LanguageMenu products={props.products} />
        <Personalized
          session={props.session}
          role={props.accountRole}
          compact
        />
        <OrderLink {...props} />
        <DashboardLink session={props.session} />
        <MobileMenu {...props} />
      </div>
    </div>
  );
}

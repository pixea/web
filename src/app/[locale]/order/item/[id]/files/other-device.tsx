import { DevicePhoneMobileIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/** Photos on another device join this bag once both use the same email. */
export default function OtherDevice({
  authenticated,
  redirect,
}: {
  authenticated: boolean;
  redirect: string;
}) {
  const t = useTranslations("Phone");
  return (
    <div className="flex max-w-prose gap-2.5 text-sm">
      <DevicePhoneMobileIcon
        aria-hidden
        className="mt-0.5 size-5 shrink-0 text-[var(--muted)]"
      />
      <div>
        <p className="font-semibold">{t("title")}</p>
        <p className="text-[var(--muted)]">
          {t(authenticated ? "account" : "benefit")}
        </p>
        {!authenticated && (
          <Link
            className="text-link"
            href={{ pathname: "/auth", query: { redirect } }}
          >
            {t("signIn")}
          </Link>
        )}
      </div>
    </div>
  );
}

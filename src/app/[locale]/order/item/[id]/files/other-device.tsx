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
    <div className="panel flex w-full max-w-2xl items-start gap-4 text-sm">
      <DevicePhoneMobileIcon
        aria-hidden
        className="mt-0.5 size-7 shrink-0 text-[var(--link)]"
      />
      <div>
        <p className="font-semibold">{t("title")}</p>
        <p className="text-[var(--muted)]">
          {t(authenticated ? "account" : "benefit")}
        </p>
        {!authenticated && (
          <Link
            className="btn btn-quiet mt-3"
            href={{ pathname: "/auth", query: { redirect } }}
          >
            {t("signIn")}
          </Link>
        )}
      </div>
    </div>
  );
}

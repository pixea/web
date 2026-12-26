import { googleLinkCookie } from "@/db/google";
import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import Access from "../access";
import VerifyForm from "./form";
import { destination } from "../destination";
import { redirect } from "next/navigation";

const AuthVerifyPage = async ({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string; google?: string }>;
}) => {
  const t = await getTranslations("AuthVerify");
  const jar = await cookies();
  const email = jar.get("email")?.value;
  const locale = await getLocale();
  const params = await searchParams;
  const path = destination(params.redirect, locale);
  if (!email)
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));

  return (
    <Access>
      <h1>{t("title")}</h1>
      <p className="[overflow-wrap:anywhere]">
        {t.rich(
          params.google === "1" && jar.has(googleLinkCookie())
            ? "linkGoogle"
            : "description",
          {
            email,
            address: (value) => (
              <strong className="font-semibold">{value}</strong>
            ),
          },
        )}
      </p>
      <VerifyForm email={email} lastPath={path} />
    </Access>
  );
};

export default AuthVerifyPage;

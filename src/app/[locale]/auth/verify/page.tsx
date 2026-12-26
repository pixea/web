import { cookies } from "next/headers";
import { Heading } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import Access from "../access";
import VerifyForm from "./form";
import { destination } from "../destination";
import { redirect } from "next/navigation";

const AuthVerifyPage = async ({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string }>;
}) => {
  const t = await getTranslations("AuthVerify");
  const email = (await cookies()).get("email")?.value;
  const locale = await getLocale();
  const path = destination((await searchParams).redirect, locale);
  if (!email)
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));

  return (
    <Access>
      <Heading as="h1" size="8" className="tracking-tight">
        {t("title")}
      </Heading>
      <p className="text-lg text-gray-11 [overflow-wrap:anywhere]">
        {t.rich("description", {
          email,
          address: (value) => (
            <strong className="font-medium text-gray-12">{value}</strong>
          ),
        })}
      </p>
      <VerifyForm email={email} lastPath={path} />
    </Access>
  );
};

export default AuthVerifyPage;

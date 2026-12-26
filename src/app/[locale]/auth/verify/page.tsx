import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/routing";
import VerifyForm from "./form";

const AuthVerifyPage = async () => {
  const t = await getTranslations("AuthVerify");
  const cookieStore = await cookies();

  const email = cookieStore.get("email")?.value;
  return (
    <div className="flex w-full max-w-md flex-col gap-4 py-6 sm:py-12">
      <h1>{t("title")}</h1>
      <p className="break-words">{t("description", { email: email || "" })}</p>
      <VerifyForm email={email} lastPath={cookieStore.get("lastPath")?.value} />
      <Link href="/auth" className="text-link self-start">
        {t("back")}
      </Link>
    </div>
  );
};

export default AuthVerifyPage;

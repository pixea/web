import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/routing";
export default async function Missing() {
  const t = await getTranslations("404");
  return (
    <section className="shop max-w-2xl">
      <h1>404 · {t("title")}</h1>
      <p>{t("description")}</p>
      <Link href="/">{t("action")}</Link>
    </section>
  );
}

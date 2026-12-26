import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";

export default async function NotFound() {
  const t = await getTranslations("404");
  return (
    <section className="my-auto max-w-md py-16 text-center">
      <h1>{t("title")}</h1>
      <p className="mb-6 mt-3 text-gray-11">{t("description")}</p>
      <Link href="/" className="btn btn-main">
        {t("action")}
      </Link>
    </section>
  );
}

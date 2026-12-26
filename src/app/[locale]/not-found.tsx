import { Link } from "@/i18n/routing";
import { Button, Heading } from "@radix-ui/themes";
import { getTranslations } from "next-intl/server";

export default async function NotFound() {
  const t = await getTranslations("404");
  return (
    <section className="my-auto max-w-md py-16 text-center">
      <Heading as="h1" size="8">
        {t("title")}
      </Heading>
      <p className="mb-6 mt-3 text-gray-11">{t("description")}</p>
      <Button asChild size="3">
        <Link href="/">{t("action")}</Link>
      </Button>
    </section>
  );
}

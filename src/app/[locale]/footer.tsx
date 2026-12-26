import { Container } from "@radix-ui/themes";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/routing";
import { PolicyLinks, readPage, SupportLinks } from "@/components/shop-info";

export default async function Footer() {
  const t = await getTranslations("Shop");
  return (
    <footer className="mt-10 border-t border-gray-6 px-4 py-8 text-gray-11">
      <Container>
        <div className="flex flex-col justify-between gap-6 sm:flex-row">
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <Link href="/" className="font-semibold text-gray-12">
              Pixea
            </Link>
            {(await readPage("about")) && (
              <Link className="hover:underline" href="/about">
                {t("about")}
              </Link>
            )}
            <Link className="hover:underline" href="/contact">
              {t("contact")}
            </Link>
            <PolicyLinks />
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <SupportLinks />
          </div>
        </div>
        <p className="mt-6 text-sm">
          © {new Date().getFullYear()} D.MEDIA, s.r.o.
        </p>
      </Container>
    </footer>
  );
}

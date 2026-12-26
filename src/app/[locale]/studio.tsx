import Image from "next/image";
import { Container } from "@radix-ui/themes";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { publicStudio } from "@/studios/server";

export default async function Studio({ locale }: { locale: Locales }) {
  const studio = await publicStudio();
  if (!studio?.name) return null;
  return (
    <aside className="border-b border-gray-5 px-4 py-3">
      <Container className="w-full">
        <Link
          href="/"
          className="inline-flex items-center gap-3 border-l-4 pl-3"
          style={{ borderColor: studio.accent ?? undefined }}
        >
          {studio.logo && (
            <Image
              unoptimized
              src="/api/studio/logo"
              alt=""
              width={100}
              height={48}
              className="max-h-11 w-20 object-contain"
            />
          )}
          <span>
            <strong className="block text-lg leading-tight break-words">
              {studio.name}
            </strong>
            <span className="text-sm text-gray-11">
              {locale === "sk"
                ? "Tlač a doručenie zabezpečuje Pixea"
                : "Printed and delivered by Pixea"}
            </span>
          </span>
        </Link>
      </Container>
    </aside>
  );
}

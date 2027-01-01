import Image from "next/image";
import { Container } from "@radix-ui/themes";
import { ArrowUpRightIcon } from "@heroicons/react/24/outline";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import type { publicStudio } from "@/studios/server";
import { homepage } from "@/studios/identity";

export default function Studio({
  locale,
  studio,
}: {
  locale: Locales;
  studio: Awaited<ReturnType<typeof publicStudio>>;
}) {
  if (!studio?.name) return null;
  const url = studio.website && homepage(studio.website);
  return (
    <aside className="border-b border-gray-5 px-4 py-4">
      <Container className="w-full">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <Link href="/" className="flex min-w-0 items-center gap-4">
            {studio.logo && (
              <Image
                unoptimized
                src="/api/studio/logo"
                alt=""
                width={112}
                height={64}
                className="max-h-16 w-auto max-w-24 shrink-0 object-contain"
              />
            )}
            <span className="min-w-0 break-words">
              <strong className="studio-title block text-3xl leading-tight">
                {studio.name}
              </strong>
              {studio.tagline && (
                <span className="mt-1 block text-sm text-gray-11">
                  {studio.tagline}
                </span>
              )}
            </span>
          </Link>
          <div className="min-w-0 text-sm text-gray-11 sm:text-right">
            {url && (
              <a
                className="text-link break-all"
                target="_blank"
                rel="noopener noreferrer"
                href={url}
              >
                {new URL(url).hostname}{" "}
                <ArrowUpRightIcon className="inline size-4" aria-hidden />
              </a>
            )}
            <p>
              {locale === "sk"
                ? "Tlač a doručenie zabezpečuje Pixea"
                : "Printed and delivered by Pixea"}
            </p>
          </div>
        </div>
      </Container>
    </aside>
  );
}

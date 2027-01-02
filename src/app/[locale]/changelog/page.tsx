import { can } from "@/lib/acl";
import { PageHeading } from "@/components/workspace-ui";
import { Container, Heading } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import {
  areas,
  kinds,
  sectionVersions,
  visibleReleases,
  type Kind,
} from "@/changelog";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import { photographer } from "@/studios/server";

const tone: Record<Kind, string> = {
  new: "text-[var(--link)]",
  improved: "text-[var(--ok)]",
  fixed: "text-[var(--muted)]",
};

export default async function ChangelogPage({
  searchParams,
}: {
  searchParams: Promise<{ area?: string }>;
}) {
  const locale = (await getLocale()) as Locales;
  const user = (await auth())?.user;
  if (!user) {
    const path = getPathname({ locale, href: "/changelog" });
    redirect("/" + locale + "/auth?" + new URLSearchParams({ redirect: path }));
  }
  const admin = can(user, "backOffice");
  if (!admin && !(await photographer())) notFound();

  const t = await getTranslations("Changelog");
  const all = visibleReleases(admin);
  const sections = sectionVersions(all);
  const wanted = (await searchParams).area;
  const area = sections.find((section) => section.area === wanted)?.area;
  const list = all
    .map((release) => ({
      ...release,
      changes: release.changes
        .filter((change) => !area || change.area === area)
        .sort(
          (a, b) =>
            kinds.indexOf(a.kind) - kinds.indexOf(b.kind) ||
            areas.indexOf(a.area) - areas.indexOf(b.area),
        ),
    }))
    .filter(({ changes }) => changes.length);
  const day = new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeZone: "UTC",
  });
  const choice =
    "flex min-h-11 items-center justify-between gap-4 rounded-[0.625rem] px-3 font-medium hover:bg-[var(--surface)] aria-[current=true]:bg-[var(--tint)] aria-[current=true]:font-semibold aria-[current=true]:text-[var(--link)]";

  return (
    <Container className="mt-6 w-full">
      <PageHeading title={t("title")} />
      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label={t("sections")} className="lg:sticky lg:top-6">
          <Link
            href="/changelog"
            prefetch={false}
            aria-current={!area}
            className={choice}
          >
            {t("all")}
            <span className="tabular-nums">{all[0]?.version}</span>
          </Link>
          {sections.map((section) => (
            <Link
              key={section.area}
              href={{ pathname: "/changelog", query: { area: section.area } }}
              prefetch={false}
              aria-current={section.area === area}
              className={choice}
            >
              {t(`areas.${section.area}`)}
              <span className="text-sm font-normal tabular-nums text-[var(--muted)]">
                {section.version}
              </span>
            </Link>
          ))}
          <p className="px-3 pt-3 text-sm text-[var(--muted)]">{t("hint")}</p>
        </nav>
        <div className="min-w-0">
          {list.map(({ version, date, changes }) => (
            <section
              key={version}
              aria-labelledby={"v" + version}
              className="border-t border-[var(--line)] py-6 first:border-0 first:pt-0"
            >
              <div className="flex flex-wrap items-baseline gap-x-3">
                <Heading as="h2" size="6" id={"v" + version}>
                  {version}
                </Heading>
                <time dateTime={date} className="text-[var(--muted)]">
                  {day.format(new Date(date))}
                </time>
              </div>
              <ul className="mt-3 grid gap-3">
                {changes.map((change) => (
                  <li
                    key={change.en}
                    className="grid gap-x-4 sm:grid-cols-[6.5rem_minmax(0,1fr)]"
                  >
                    <span className={"font-semibold " + tone[change.kind]}>
                      {t(`kinds.${change.kind}`)}
                    </span>
                    <span>
                      {change[locale]}
                      {!area && (
                        <span className="block text-sm text-[var(--muted)]">
                          {t(`areas.${change.area}`)}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </Container>
  );
}

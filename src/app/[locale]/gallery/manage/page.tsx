import { FieldLabel } from "@/components/field-label";
import { Action, PageHeading, Status } from "@/components/workspace-ui";
import { Container, TextField } from "@radix-ui/themes";
import { CameraIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import Image from "next/image";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import getDb from "@/db";
import { listGalleries } from "@/studios/gallery-list";
import { Link } from "@/i18n/navigation";
import Expiration from "./expiration";
import Studio from "./studio";
import { site, studioUser } from "@/studios/server";
import { createGallery } from "../actions";
import { deadlineLabel } from "@/studios/deadline";

export default async function GalleriesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const result = await listGalleries(getDb(), await studioUser());
  if (!result) notFound();
  const { owner, galleries: list } = result;
  const locale = await getLocale();
  const sk = locale === "sk";
  const { root, domain, preview } = await site();
  const settings = (await searchParams).view === "studio";
  return (
    <Container className="w-full mt-5">
      <div className="flex items-center gap-4">
        {owner.logo && (
          <Image
            unoptimized
            src="/api/studio/logo?mine"
            alt=""
            width={68}
            height={56}
            className="h-14 w-16 shrink-0 rounded-xl bg-white object-contain p-1"
          />
        )}
        <div className="min-w-0 flex-1">
          <PageHeading
            title={owner.name || (sk ? "Moje galérie" : "My galleries")}
            lead={
              owner.slug && (
                <span className="break-all">
                  {owner.slug}.{domain}
                </span>
              )
            }
          />
        </div>
      </div>
      <nav className="tabs mb-6 mt-4">
        <Link
          href="/gallery/manage"
          aria-current={!settings ? "page" : undefined}
        >
          {sk ? "Galérie" : "Galleries"}
        </Link>
        <Link
          href={{ pathname: "/gallery/manage", query: { view: "studio" } }}
          aria-current={settings ? "page" : undefined}
        >
          {sk ? "Nastavenia štúdia" : "Studio settings"}
        </Link>
      </nav>
      {settings ? (
        <Studio
          sk={sk}
          root={domain}
          preview={preview}
          slug={owner.slug}
          name={owner.name}
          accent={owner.accent}
          background={owner.background}
          tagline={owner.tagline}
          website={owner.website}
          typography={owner.typography}
          logo={!!owner.logo}
        />
      ) : (
        <div className="grid items-start gap-8 md:grid-cols-[1.25fr_1fr]">
          <form className="card !gap-5 md:order-last" action={createGallery}>
            <h2>{sk ? "Nová galéria" : "New gallery"}</h2>
            <label className="grid min-w-0 grow gap-2 font-medium">
              <FieldLabel required>
                {sk ? "Názov novej galérie" : "New gallery name"}
              </FieldLabel>
              <TextField.Root
                size="3"
                name="title"
                autoComplete="off"
                maxLength={100}
                pattern=".*\S.*"
                required
                placeholder={sk ? "Rodina Nováková" : "The Novák family"}
              />
            </label>
            <Expiration sk={sk} />
            <p className="min-w-0 break-words text-sm text-gray-11">
              {sk ? "Súkromný odkaz na " : "Private link on "}
              <strong>
                {owner.slug && !preview ? owner.slug + "." : ""}
                {root}
              </strong>
            </p>
            <Action kind="main" type="submit" className="justify-self-end">
              {sk ? "Vytvoriť" : "Create gallery"}
            </Action>
          </form>
          <section className="min-w-0">
            <h2 className="mb-2">
              {sk ? "Galérie klientov" : "Client galleries"}{" "}
              <span className="ml-1 text-gray-11">{list.length}</span>
            </h2>
            {!list.length && (
              <p className="py-4 text-gray-11">
                {sk
                  ? "Vytvorte prvú galériu a nahrajte fotografie. Klienti ich uvidia až po zdieľaní odkazu."
                  : "Create your first gallery and add photos. Clients only see them once you share a private link."}
              </p>
            )}
            <ul className="divide-y divide-gray-6">
              {list.map((gallery) => (
                <li key={gallery.id}>
                  {gallery.status === "expired" ? (
                    <div className="flex items-center justify-between gap-4 py-4 text-gray-11">
                      <span className="min-w-0 break-words">
                        {gallery.title}
                      </span>
                      <span className="shrink-0 text-sm">
                        {sk ? "Platnosť skončila" : "Expired"}
                      </span>
                    </div>
                  ) : (
                    <Link
                      prefetch={false}
                      href={{
                        pathname: "/gallery/manage/[id]",
                        params: { id: gallery.id },
                      }}
                      className="group flex items-center gap-3 py-4"
                    >
                      {gallery.cover ? (
                        <Image
                          unoptimized
                          alt=""
                          width={80}
                          height={68}
                          src={`/api/gallery/${gallery.id}?owner=1&preview=1&photo=${gallery.cover}&v=${gallery.revision}`}
                          className="h-16 w-16 rounded-xl object-cover sm:w-20"
                        />
                      ) : (
                        <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-gray-2 sm:w-20">
                          <CameraIcon
                            className="size-6 text-gray-11"
                            aria-hidden
                          />
                        </span>
                      )}
                      <span className="min-w-0 flex-1 break-words">
                        <span className="font-semibold group-hover:underline">
                          {gallery.title}
                        </span>
                        {gallery.expiresAt && (
                          <span className="block text-sm text-gray-11">
                            {deadlineLabel(gallery.expiresAt, locale)}
                          </span>
                        )}
                      </span>
                      <Status
                        tone={gallery.status === "shared" ? "ok" : "quiet"}
                      >
                        {gallery.status === "shared"
                          ? sk
                            ? "Zdieľaná"
                            : "Shared"
                          : sk
                            ? "Súkromná"
                            : "Private"}
                      </Status>
                      <ChevronRightIcon
                        className="size-4 shrink-0 text-gray-11"
                        aria-hidden
                      />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </Container>
  );
}

import { FieldLabel } from "@/components/field-label";
import { Action, Card, PageHeading } from "@/components/workspace-ui";
import { Container, TextField } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import getDb from "@/db";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import Expiration from "./expiration";
import GalleryCards, { type Row } from "./cards";
import { photographer, site } from "@/studios/server";
import { expired, galleryCards } from "@/studios/selections";
import { createGallery } from "../actions";
import { plural } from "@/utils/plural";

const day = 86_400_000;
const clock = () => Date.now();

export default async function GalleriesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const owner = await photographer();
  if (!owner) notFound();
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  // Where the brand used to be.
  if ((await searchParams).view === "studio")
    redirect(getPathname({ locale, href: "/studio/brand" }));
  const { root, domain, preview } = await site();
  const cards = await galleryCards(getDb().$client, owner.userId);
  const now = clock();
  const date = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Bratislava",
  });
  const rows = cards.map((card): Row => {
    const left = card.expiresAt === null ? null : card.expiresAt - now;
    return {
      id: card.id,
      title: card.title,
      client: card.client,
      cover: card.cover,
      revision: card.revision,
      photos: card.photos,
      state: expired(card, now)
        ? "expired"
        : !card.shared
          ? "private"
          : left !== null && left < 7 * day
            ? "ending"
            : "shared",
      deadline:
        card.expiresAt === null
          ? null
          : (sk ? "do " : "until ") + date.format(new Date(card.expiresAt)),
      days: left === null ? null : Math.floor(left / day),
      did: card.shared
        ? card.downloaded
          ? "downloaded"
          : card.opened
            ? "opened"
            : "nothing"
        : null,
      picked: card.waiting ? card.picked : 0,
    };
  });
  const news = rows.flatMap((row) => {
    const card = cards.find(({ id }) => id === row.id)!;
    if (row.state === "expired") return [];
    if (row.picked)
      return [
        {
          id: row.id,
          selection: true,
          title:
            (card.sender ?? card.client ?? (sk ? "Klient" : "The client")) +
            (sk
              ? ": výber " + plural(row.picked, "fotky", "fotiek")
              : " picked " + plural(row.picked, "photo", "photos")),
          action: sk ? "Pozrieť výber" : "See selection",
          name: row.title,
        },
      ];
    if (row.state === "ending" && row.did !== "downloaded")
      return [
        {
          id: row.id,
          selection: false,
          title: sk
            ? "Galéria čoskoro končí a klient si fotky nestiahol"
            : "The gallery ends soon and the photos aren’t downloaded",
          action: sk ? "Predĺžiť" : "Extend",
          name: row.title,
        },
      ];
    return [];
  });
  return (
    <Container className="w-full" mt="5">
      <PageHeading
        title={sk ? "Moje galérie" : "My galleries"}
        lead={
          owner.slug && (
            <span className="break-all">
              {owner.slug}.{domain}
            </span>
          )
        }
      >
        {cards.length > 0 && (
          <Action kind="main" asChild className="lg:hidden">
            <a href="#new">{sk ? "Nová galéria" : "New gallery"}</a>
          </Action>
        )}
      </PageHeading>
      {news.length > 0 && (
        <Card
          className="mt-5"
          tone="task"
          title={sk ? "Čo je nové u klientov" : "News from clients"}
        >
          <ul>
            {news.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] py-3"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <strong className="font-semibold">{item.title}</strong>
                  <span className="block text-[0.9375rem]">{item.name}</span>
                </div>
                <Action asChild>
                  <Link
                    prefetch={false}
                    href={{
                      pathname: "/gallery/manage/[id]",
                      params: { id: item.id },
                      query: item.selection ? { tab: "selection" } : {},
                    }}
                  >
                    {item.action}
                  </Link>
                </Action>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="my-5 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <GalleryCards rows={rows} sk={sk} />
        <form
          className={
            "card !gap-5 " + (cards.length ? "" : "max-lg:order-first")
          }
          action={createGallery}
          id="new"
        >
          <h2>{sk ? "Nová galéria" : "New gallery"}</h2>
          <label className="grid min-w-0 gap-1.5 font-medium">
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
              placeholder={sk ? "Svadba v Tatrách" : "Wedding in the Tatras"}
            />
          </label>
          <label className="grid min-w-0 gap-1.5 font-medium">
            <FieldLabel required={false}>{sk ? "Klient" : "Client"}</FieldLabel>
            <TextField.Root
              size="3"
              name="client"
              autoComplete="off"
              maxLength={100}
              list="clients"
              placeholder={sk ? "Rodina Nováková" : "The Novák family"}
            />
            <datalist id="clients">
              {[...new Set(cards.flatMap(({ client }) => client ?? []))].map(
                (client) => (
                  <option key={client} value={client} />
                ),
              )}
            </datalist>
          </label>
          <Expiration sk={sk} />
          <p className="min-w-0 break-words text-sm text-[var(--muted)]">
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
      </div>
    </Container>
  );
}

import { Container } from "@radix-ui/themes";
import Image from "next/image";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { TimeAgo } from "@/components/time-ago";
import { Action, Card, PageHeading, Status } from "@/components/workspace-ui";
import getDb from "@/db";
import { Link } from "@/i18n/navigation";
import {
  byClient,
  expired,
  galleryCards,
  nextStep,
  type Step,
} from "@/studios/selections";
import { photographer } from "@/studios/server";
import { plural } from "@/utils/plural";

const clock = () => Date.now();

export default async function ClientsPage() {
  const owner = await photographer();
  if (!owner) notFound();
  const sk = (await getLocale()) === "sk";
  const cards = await galleryCards(getDb().$client, owner.userId);
  const now = clock();
  const clients = byClient(cards, now);
  const unnamed = cards.filter((card) => !card.client && !expired(card, now));
  const steps: Record<Step, [string, string]> = sk
    ? {
        selection: ["Poslal výber", "Pozrieť výber"],
        upload: ["Galéria je prázdna", "Nahrať fotky"],
        share: ["Fotky ešte nevidí", "Zdieľať"],
        remind: ["Ešte neotvoril galériu", "Pripomenúť"],
        open: ["Galériu otvoril", "Otvoriť"],
      }
    : {
        selection: ["Sent a selection", "See selection"],
        upload: ["The gallery is empty", "Add photos"],
        share: ["Can’t see the photos yet", "Share"],
        remind: ["Hasn’t opened the gallery", "Remind"],
        open: ["Opened the gallery", "Open"],
      };
  return (
    <Container className="w-full" mt="5">
      <PageHeading title={sk ? "Klienti" : "Clients"} />
      <div className="my-5 grid gap-5">
        {!clients.length && (
          <p className="text-[var(--muted)]">
            {sk
              ? "Klienti sa tu objavia, keď ku galérii napíšete, pre koho je."
              : "Clients appear here once you say who a gallery is for."}
          </p>
        )}
        {clients.map(({ name, galleries }) => (
          <Card
            key={name}
            title={name}
            action={
              <span className="text-[var(--muted)]">
                {sk
                  ? plural(galleries.length, "galéria", "galérie", "galérií")
                  : plural(galleries.length, "gallery", "galleries")}
              </span>
            }
          >
            <ul>
              {galleries.map((card) => {
                const step = nextStep(card);
                const last = card.waiting ?? card.downloaded ?? card.opened;
                return (
                  <li
                    key={card.id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-[var(--line)] py-3"
                  >
                    {card.cover ? (
                      <Image
                        unoptimized
                        alt=""
                        width={96}
                        height={72}
                        src={`/api/gallery/${card.id}?owner=1&preview=1&photo=${card.cover}&v=${card.revision}`}
                        className="aspect-[4/3] w-20 rounded-lg object-cover"
                      />
                    ) : (
                      <span className="aspect-[4/3] w-20 rounded-lg bg-[var(--surface)]" />
                    )}
                    <div className="min-w-0 flex-1 basis-44">
                      <strong className="font-semibold [overflow-wrap:anywhere]">
                        {card.title}
                      </strong>
                      <span className="block text-[0.9375rem] text-[var(--muted)]">
                        {sk
                          ? plural(card.photos, "fotka", "fotky", "fotiek")
                          : plural(card.photos, "photo", "photos")}
                      </span>
                    </div>
                    <div className="min-w-0 basis-52">
                      {step === "selection" ? (
                        <Status tone="info">{steps[step][0]}</Status>
                      ) : step === "open" && card.downloaded ? (
                        sk ? (
                          "Stiahol fotky"
                        ) : (
                          "Downloaded the photos"
                        )
                      ) : (
                        steps[step][0]
                      )}
                      {last && (
                        <span className="block text-[0.9375rem] text-[var(--muted)]">
                          <TimeAgo date={new Date(last).toISOString()} />
                        </span>
                      )}
                    </div>
                    <Action asChild>
                      <Link
                        prefetch={false}
                        href={{
                          pathname: "/gallery/manage/[id]",
                          params: { id: card.id },
                          query:
                            step === "selection" ? { tab: "selection" } : {},
                        }}
                      >
                        {steps[step][1]}
                        <span className="sr-only"> {card.title}</span>
                      </Link>
                    </Action>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
        {unnamed.length > 0 && (
          <Card
            tone="quiet"
            title={sk ? "Galérie bez klienta" : "Galleries without a client"}
          >
            <p>
              {sk
                ? "Otvorte galériu a doplňte, pre koho je."
                : "Open a gallery and say who it is for."}
            </p>
            <ul className="flex flex-wrap gap-x-5 gap-y-1">
              {unnamed.map((card) => (
                <li key={card.id}>
                  <Link
                    prefetch={false}
                    className="text-link inline-flex min-h-11 items-center"
                    href={{
                      pathname: "/gallery/manage/[id]",
                      params: { id: card.id },
                    }}
                  >
                    {card.title}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </Container>
  );
}

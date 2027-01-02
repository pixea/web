"use client";

import { CameraIcon } from "@heroicons/react/24/outline";
import Image from "next/image";
import { useState } from "react";
import { Status } from "@/components/workspace-ui";
import { Link } from "@/i18n/navigation";
import { plural } from "@/utils/plural";

export type Row = {
  id: string;
  title: string;
  client: string | null;
  cover: string | null;
  revision: number;
  photos: number;
  state: "private" | "shared" | "ending" | "expired";
  deadline: string | null;
  days: number | null;
  did: "nothing" | "opened" | "downloaded" | null;
  picked: number;
};
type Tab = "all" | "shared" | "private" | "ending" | "expired";

export default function GalleryCards({
  rows,
  sk,
}: {
  rows: Row[];
  sk: boolean;
}) {
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const groups: Record<Tab, (row: Row) => boolean> = {
    all: () => true,
    shared: ({ state }) => state === "shared" || state === "ending",
    private: ({ state }) => state === "private",
    ending: ({ state }) => state === "ending",
    expired: ({ state }) => state === "expired",
  };
  const names: Record<Tab, string> = sk
    ? {
        all: "Všetky",
        shared: "Zdieľané",
        private: "Súkromné",
        ending: "Čoskoro končia",
        expired: "Skončené",
      }
    : {
        all: "All",
        shared: "Shared",
        private: "Private",
        ending: "Ending soon",
        expired: "Ended",
      };
  const wanted = query.trim().toLocaleLowerCase();
  const shown = rows.filter(
    (row) =>
      groups[tab](row) &&
      (!wanted ||
        `${row.title} ${row.client ?? ""}`
          .toLocaleLowerCase()
          .includes(wanted)),
  );
  return (
    <section className="grid min-w-0 content-start gap-4">
      {rows.length > 3 && (
        <input
          type="search"
          className="input"
          value={query}
          onChange={({ target }) => setQuery(target.value)}
          aria-label={sk ? "Hľadať galériu" : "Search galleries"}
          placeholder={sk ? "Názov alebo klient" : "Title or client"}
        />
      )}
      <div className="tabs" role="group" aria-label={sk ? "Stav" : "State"}>
        {(Object.keys(groups) as Tab[]).map((key) => {
          const count = rows.filter(groups[key]).length;
          if (!count && key !== "all") return null;
          return (
            <button
              key={key}
              type="button"
              aria-current={key === tab ? "true" : undefined}
              onClick={() => setTab(key)}
            >
              {names[key]} {count}
            </button>
          );
        })}
      </div>
      {!shown.length && (
        <p className="text-[var(--muted)]">
          {rows.length
            ? sk
              ? "Nič sme nenašli."
              : "Nothing found."
            : sk
              ? "Vytvorte prvú galériu a nahrajte fotografie. Klienti ich uvidia až po zdieľaní odkazu."
              : "Create your first gallery and add photos. Clients only see them once you share a private link."}
        </p>
      )}
      <ul className="grid gap-x-4 gap-y-6 xs:grid-cols-2 xl:grid-cols-3">
        {shown.map((row) => {
          const picture =
            row.cover && row.state !== "expired" ? (
              <Image
                unoptimized
                alt=""
                width={480}
                height={360}
                src={`/api/gallery/${row.id}?owner=1&preview=1&photo=${row.cover}&v=${row.revision}`}
                className="aspect-[4/3] w-full rounded-2xl object-cover"
              />
            ) : (
              <span className="grid aspect-[4/3] w-full place-items-center rounded-2xl bg-[var(--surface)] text-[var(--muted)]">
                <CameraIcon className="size-8" aria-hidden />
              </span>
            );
          const body = (
            <>
              {picture}
              <span className="flex flex-wrap items-center justify-between gap-x-3">
                <strong className="min-w-0 text-lg font-semibold [overflow-wrap:anywhere] group-hover:underline">
                  {row.title}
                </strong>
                {row.state === "expired" ? (
                  <Status>{sk ? "Platnosť skončila" : "Expired"}</Status>
                ) : row.state === "ending" ? (
                  <Status tone="warn">
                    {row.days === 0
                      ? sk
                        ? "Končí dnes"
                        : "Ends today"
                      : sk
                        ? "Končí o " + plural(row.days!, "deň", "dni", "dní")
                        : "Ends in " + plural(row.days!, "day", "days")}
                  </Status>
                ) : (
                  <Status tone={row.state === "shared" ? "ok" : "quiet"}>
                    {row.state === "shared"
                      ? sk
                        ? "Zdieľaná"
                        : "Shared"
                      : sk
                        ? "Súkromná"
                        : "Private"}
                  </Status>
                )}
              </span>
              <span className="text-[0.9375rem] text-[var(--muted)]">
                {[
                  row.client,
                  sk
                    ? plural(row.photos, "fotka", "fotky", "fotiek")
                    : plural(row.photos, "photo", "photos"),
                  row.state !== "expired" && row.deadline,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </span>
              {row.picked > 0 ? (
                <span className="text-[0.9375rem] font-semibold text-[var(--link)]">
                  {sk
                    ? "Klient vybral " +
                      plural(row.picked, "fotku", "fotky", "fotiek")
                    : "The client picked " +
                      plural(row.picked, "photo", "photos")}
                </span>
              ) : (
                row.did && (
                  <span className="text-[0.9375rem]">
                    {
                      (sk
                        ? {
                            nothing: "Klient ju ešte neotvoril",
                            opened: "Klient ju otvoril",
                            downloaded: "Klient stiahol fotky",
                          }
                        : {
                            nothing: "Not opened yet",
                            opened: "Opened by the client",
                            downloaded: "Photos downloaded",
                          })[row.did]
                    }
                  </span>
                )
              )}
            </>
          );
          return (
            <li key={row.id} data-gallery={row.id}>
              {row.state === "expired" ? (
                <div className="grid gap-1.5">{body}</div>
              ) : (
                <Link
                  prefetch={false}
                  className="group grid gap-1.5"
                  href={{
                    pathname: "/gallery/manage/[id]",
                    params: { id: row.id },
                  }}
                >
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

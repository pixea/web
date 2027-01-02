"use client";

import { useTransition } from "react";
import { useToast } from "@/components/toast/toast";
import { Action, Card } from "@/components/workspace-ui";
import type { Part, Version } from "@/shop/products/versions";
import { restoreProductAction } from "../actions";

const names: Record<Part, [string, string]> = {
  name: ["názov", "name"],
  slug: ["adresa", "address"],
  description: ["popis", "description"],
  image: ["obrázok", "picture"],
  files: ["počet fotiek", "number of photos"],
  size: ["rozmery a ceny", "sizes and prices"],
  configuration: ["možnosti", "options"],
  pricing: ["výpočet ceny", "price formula"],
  materialRules: ["materiál", "material"],
};

export default function History({
  id,
  updated,
  versions,
  unsaved,
  sk,
}: {
  id: string;
  updated: string;
  versions: Version[];
  unsaved: boolean;
  sk: boolean;
}) {
  const { show } = useToast();
  const [pending, start] = useTransition();
  const date = new Intl.DateTimeFormat(sk ? "sk" : "en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });
  return (
    <Card title={sk ? "Predošlé verzie" : "Earlier versions"}>
      <p className="text-[var(--muted)]">
        {unsaved
          ? sk
            ? "Najprv uložte rozpracované zmeny."
            : "Save your changes first."
          : sk
            ? "Obnovením sa vrátia údaje spred danej zmeny. Prijatých objednávok sa to netýka."
            : "Restoring brings back what was there before the change. Accepted orders stay the same."}
      </p>
      {versions.length ? (
        <ol>
          {versions.map((version) => (
            <li
              key={version.id}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] py-3"
            >
              <div className="min-w-0 flex-1 basis-52">
                <strong className="font-semibold">
                  {(sk ? "Zmenené: " : "Changed: ") +
                    version.changed
                      .map((part) => names[part][sk ? 0 : 1])
                      .join(", ")}
                </strong>
                <span className="block text-[0.9375rem] text-[var(--muted)]">
                  {date.format(new Date(version.at))}
                  {version.by && ", " + version.by}
                </span>
              </div>
              <Action
                type="button"
                disabled={pending || unsaved}
                onClick={() =>
                  start(async () => {
                    if (
                      await restoreProductAction(id, version.id, updated).catch(
                        () => false,
                      )
                    )
                      // The editor starts again from the restored product.
                      return location.reload();
                    show({
                      type: "error",
                      message: sk
                        ? "Verziu sa nepodarilo obnoviť. Obnovte stránku."
                        : "The version wasn’t restored. Reload the page.",
                    });
                  })
                }
              >
                {sk ? "Obnoviť pred zmenou" : "Restore as before"}
              </Action>
            </li>
          ))}
        </ol>
      ) : (
        <p>
          {sk
            ? "Produkt sa odvtedy, čo verzie ukladáme, nezmenil."
            : "The product hasn’t changed since we started keeping versions."}
        </p>
      )}
    </Card>
  );
}

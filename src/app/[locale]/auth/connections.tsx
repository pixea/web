"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ClipboardDocumentIcon, CheckIcon } from "@heroicons/react/24/outline";
import { idleDays, reviewDays, servers } from "@/mcp/identity";

export type Endpoint = { server: keyof typeof servers; url: string };

export default function Connections({ endpoints }: { endpoints: Endpoint[] }) {
  const t = useTranslations("Auth.mcp");
  const [selected, select] = useState(0);
  const [copy, setCopy] = useState<{
    url: string;
    result: "copied" | "manual";
  }>();
  const { server, url } = endpoints[selected] ?? endpoints[0];
  const live = url.startsWith("https://pixea.sk/");
  const result = copy?.url === url ? copy.result : undefined;
  const Icon = result === "copied" ? CheckIcon : ClipboardDocumentIcon;

  return (
    <section className="my-7 max-w-3xl space-y-6">
      <header className="flex flex-wrap items-center gap-3">
        <h2>{t("title")}</h2>
        <span className="rounded-full bg-[var(--tint)] px-3 py-1 text-sm font-semibold text-blue-11">
          {t("beta")}
        </span>
      </header>
      <fieldset className="rounded-3xl border border-[var(--line)] p-4 sm:p-6">
        <legend className="px-2 text-lg font-bold">1. {t("choose")}</legend>
        <div className="flex flex-wrap gap-2">
          {endpoints.map((endpoint, i) => (
            <button
              type="button"
              key={endpoint.server}
              aria-pressed={endpoint.server === server}
              className={
                endpoint.server === server ? "btn btn-main" : "btn btn-quiet"
              }
              onClick={() => {
                select(i);
                setCopy(undefined);
              }}
            >
              {servers[endpoint.server].title}
            </button>
          ))}
        </div>
        <p className="mt-4">{t(server)}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <textarea
            rows={2}
            className="min-w-0 flex-1 basis-72 resize-none rounded-xl border border-[var(--edge)] bg-[var(--surface)] p-2 font-mono text-sm [overflow-wrap:anywhere]"
            aria-label="MCP URL"
            readOnly
            value={url}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button
            type="button"
            className="btn btn-quiet gap-1.5"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                setCopy({ url, result: "copied" });
              } catch {
                setCopy({ url, result: "manual" });
              }
            }}
          >
            <Icon className="size-5" aria-hidden />
            <span aria-live="polite">
              {t(result === "copied" ? "copied" : "copy")}
            </span>
          </button>
        </div>
        {result === "manual" && <p role="status">{t("manual")}</p>}
      </fieldset>
      <div>
        <h3 className="mb-3 text-lg font-bold">2. {t("add")}</h3>
        {(["chat", "gemini"] as const).map((client) => (
          <details className="border-b border-[var(--line)] py-3" key={client}>
            <summary className="cursor-pointer font-semibold text-blue-11">
              {client === "chat" ? "ChatGPT" : "Gemini"}
            </summary>
            <p className="my-2">{t(client)}</p>
            <a
              className="text-link"
              target="_blank"
              rel="noreferrer"
              href={
                client === "chat"
                  ? "https://help.openai.com/en/articles/12584461"
                  : "https://support.google.com/gemini/answer/17209137"
              }
            >
              {t("help")} ↗
            </a>
          </details>
        ))}
      </div>
      <div className="space-y-2">
        <h3 className="text-lg font-bold">3. {t("allow")}</h3>
        <p>{t("check")}</p>
        <p className="font-semibold">{t(live ? "live" : "dev")}</p>
        <p>
          {t("renewal", { days: idleDays[server], review: reviewDays[server] })}
        </p>
        <form action="/api/connections" method="get">
          <button type="submit" className="text-link">
            {t("manage")} →
          </button>
        </form>
      </div>
    </section>
  );
}

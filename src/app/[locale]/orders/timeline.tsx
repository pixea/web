import { EnvelopeIcon } from "@heroicons/react/24/outline";
import type { Locales } from "@/i18n/locales";

export type TimelineEntry = {
  id: string;
  created: string | null;
  customer: number;
  /** Missing on automatic emails, which only show their title. */
  body?: string | null;
  title?: string;
  /** Not sent yet. */
  waiting?: boolean;
  /** How the customer wrote to us. */
  via?: string;
};

/** Messages from both sides, with the automatic emails in between. */
export default function Timeline({
  entries,
  locale,
  recent = 20,
}: {
  entries: TimelineEntry[];
  locale: Locales;
  recent?: number;
}) {
  const sk = locale === "sk";
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });
  const list = (rows: TimelineEntry[]) => (
    <ol className="grid gap-3">
      {rows.map(({ id, customer, created, body, title, waiting, via }) => {
        const meta = [
          created && date.format(new Date(created)),
          waiting && (sk ? "čaká na odoslanie" : "waiting to be sent"),
        ]
          .filter(Boolean)
          .join(" · ");
        if (!body)
          return (
            <li
              key={id}
              className="flex items-start gap-2 text-sm text-[var(--muted)]"
            >
              <EnvelopeIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {title} · <time dateTime={created ?? undefined}>{meta}</time>
              </span>
            </li>
          );
        return (
          <li
            key={id}
            className={`min-w-0 max-w-[92%] rounded-2xl px-4 py-3 ${
              customer
                ? "justify-self-start border border-[var(--edge)] bg-[var(--page)]"
                : "justify-self-end bg-[var(--tint)]"
            }`}
          >
            <div className="mb-1 flex flex-wrap items-baseline gap-x-2 text-sm">
              <strong className="font-semibold">
                {customer ? (sk ? "Zákazník" : "Customer") : "Pixea"}
              </strong>
              <span className="text-[var(--muted)]">
                {via && via + " · "}
                <time dateTime={created ?? undefined}>{meta}</time>
              </span>
            </div>
            {title && <p className="font-medium">{title}</p>}
            <p className="whitespace-pre-line [overflow-wrap:anywhere]">
              {body}
            </p>
          </li>
        );
      })}
    </ol>
  );
  const older = entries.slice(0, -recent);
  return (
    <div className="grid gap-3">
      {older.length > 0 && (
        <details>
          <summary className="cursor-pointer py-2 text-sm font-medium text-[var(--link)] hover:underline">
            {sk ? "Staršie správy" : "Earlier messages"} ({older.length})
          </summary>
          <div className="mt-2">{list(older)}</div>
        </details>
      )}
      {list(entries.slice(-recent))}
    </div>
  );
}

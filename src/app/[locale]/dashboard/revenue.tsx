import { Card } from "@/components/workspace-ui";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";

/** What was ordered in the last seven days, day by day. */
export default function Revenue({
  days,
  before,
  count,
  today,
  locale,
}: {
  days: { date: string; cents: number }[];
  /** The seven days before these. */
  before: number;
  count: number;
  today: { count: number; cents: number };
  locale: Locales;
}) {
  const sk = locale === "sk";
  const total = days.reduce((sum, { cents }) => sum + cents, 0);
  const top = Math.max(...days.map(({ cents }) => cents), 1);
  const change = before ? Math.round((total / before - 1) * 100) : undefined;
  const format = (date: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(
      new Date(date),
    );
  return (
    <Card
      className="mt-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] sm:items-end"
      data-revenue
    >
      <div>
        <h2>{sk ? "Objednané za 7 dní" : "Ordered in 7 days"}</h2>
        <p className="mt-2 text-3xl font-bold tabular-nums">
          {money(total, locale)}
        </p>
        <p className="mt-1 text-[0.9375rem] text-[var(--muted)]">
          {(sk ? "Objednávky: " : "Orders: ") + count}
          {change !== undefined &&
            (sk
              ? `, ${change < 0 ? "o " + -change + " % menej" : "o " + change + " % viac"} ako týždeň predtým`
              : `, ${Math.abs(change)}% ${change < 0 ? "less" : "more"} than the week before`)}
        </p>
        <p className="text-[0.9375rem] text-[var(--muted)]">
          {sk ? "Dnes: " : "Today: "}
          <strong className="font-semibold text-[var(--ink)]">
            {today.count} ({money(today.cents, locale)})
          </strong>
        </p>
      </div>
      <ol className="grid h-28 grid-cols-7 gap-1">
        {days.map(({ date, cents }, i) => (
          <li
            key={date}
            title={`${format(date, { dateStyle: "medium" })}: ${money(cents, locale)}`}
            className="grid grid-rows-[1fr_auto] gap-1 text-center"
          >
            <span className="flex items-end justify-center">
              <span
                aria-hidden
                className="w-full max-w-8 rounded-t bg-[var(--action)]"
                style={{
                  height: cents ? `max(4px, ${(cents / top) * 100}%)` : 1,
                  opacity: i === days.length - 1 ? 1 : 0.55,
                }}
              />
            </span>
            <span className="text-sm text-[var(--muted)]">
              {format(date, { weekday: "short" })}
              <span className="sr-only">: {money(cents, locale)}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

import type { Locales } from "@/i18n/locales";
import { workingHours } from "@/shop/attention";

/** Says whether the clock is running now, instead of quoting the timetable. */
export default function WorkingHours({
  now,
  locale,
}: {
  now: number;
  locale: Locales;
}) {
  const { open, change } = workingHours(now);
  const sk = locale === "sk";
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(sk ? "sk" : "en-GB", {
      ...options,
      timeZone: "Europe/Bratislava",
    }).format(change);
  const time = format({ hour: "numeric", minute: "2-digit" });
  const day = format({ weekday: "long", day: "numeric", month: "long" });
  const today =
    day ===
    new Intl.DateTimeFormat(sk ? "sk" : "en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "Europe/Bratislava",
    }).format(now);
  return (
    <p className="flex items-center gap-2 text-[0.9375rem] text-[var(--muted)]">
      <span
        aria-hidden
        className={`size-2.5 shrink-0 rounded-full ${open ? "bg-[var(--ok)]" : "bg-[var(--edge)]"}`}
      />
      <span>
        {open
          ? sk
            ? `Máme pracovný čas, dnes do ${time}.`
            : `We’re within working hours, today until ${time}.`
          : sk
            ? `Sme mimo pracovného času. Začíname ${today ? "dnes" : day} o ${time}.`
            : `We’re outside working hours. Back ${today ? "today" : "on " + day} at ${time}.`}
      </span>
    </p>
  );
}

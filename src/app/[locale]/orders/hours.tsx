"use client";

import { useEffect, useState } from "react";
import type { Locales } from "@/i18n/locales";

const zone = "Europe/Bratislava";
const weekdays = {
  sk: {
    Mon: "v pondelok",
    Tue: "v utorok",
    Wed: "v stredu",
    Thu: "vo štvrtok",
    Fri: "v piatok",
  },
  en: {
    Mon: "on Monday",
    Tue: "on Tuesday",
    Wed: "on Wednesday",
    Thu: "on Thursday",
    Fri: "on Friday",
  },
};

/** Never longer than one working day. */
function left(ms: number) {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return [hours && `${hours} h`, minutes % 60 && `${minutes % 60} min`]
    .filter(Boolean)
    .join(" ");
}

/** The shop's clock: the time there, until when it is open and how much of
 *  the day is left. It runs on the server's time, not the device's. */
export default function WorkingHours({
  now,
  open,
  change,
  locale,
}: {
  now: number;
  open: boolean;
  change: number;
  locale: Locales;
}) {
  const [time, setTime] = useState(now);
  useEffect(() => {
    const ahead = now - Date.now();
    const timer = setInterval(() => setTime(Date.now() + ahead), 1000);
    return () => clearInterval(timer);
  }, [now]);
  const sk = locale === "sk";
  const format = (at: number, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(sk ? "sk" : "en-GB", {
      ...options,
      timeZone: zone,
    }).format(at);
  const clock = (at: number) =>
    format(at, { hour: "numeric", minute: "2-digit" });
  const date = (at: number) =>
    format(at, { weekday: "long", day: "numeric", month: "long" });
  const weekday = new Intl.DateTimeFormat("en", {
    weekday: "short",
    timeZone: zone,
  }).format(change) as keyof (typeof weekdays)["sk"];
  const opens =
    date(change) === date(time)
      ? ""
      : date(change) === date(time + 86_400_000)
        ? sk
          ? "zajtra "
          : "tomorrow "
        : change - time > 6 * 86_400_000
          ? format(change, { day: "numeric", month: "long" }) + " "
          : weekdays[locale][weekday] + " ";
  const remaining = change - time;
  const soon = open && remaining <= 3_600_000;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
      <div className="flex items-baseline gap-3">
        <time
          dateTime={new Date(time).toISOString()}
          className="text-4xl font-bold leading-none tabular-nums"
        >
          {clock(time)}
        </time>
        <span className="font-semibold">{date(time)}</span>
      </div>
      <p
        className={
          "flex items-center gap-2 rounded-full px-3 py-1.5 font-semibold " +
          (soon
            ? "bg-[color-mix(in_srgb,var(--brand-yellow)_24%,var(--page))]"
            : open
              ? "bg-green-3 text-green-12"
              : "bg-[var(--surface)]")
        }
      >
        <span
          aria-hidden
          className={`size-2.5 shrink-0 rounded-full ${soon ? "bg-[var(--brand-yellow)]" : open ? "bg-[var(--ok)]" : "bg-[var(--edge)]"}`}
        />
        {open
          ? sk
            ? `Otvorené do ${clock(change)}, ešte ${left(remaining)}`
            : `Open until ${clock(change)}, ${left(remaining)} left`
          : sk
            ? `Zatvorené, otvárame ${opens}o ${clock(change)}`
            : `Closed, opens ${opens}at ${clock(change)}`}
      </p>
    </div>
  );
}

import { stages } from "./sequence.ts";
import { DateTime } from "luxon";

const zone = "Europe/Bratislava";
const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const holidays = new Set([101, 106, 501, 705, 829, 1101, 1224, 1225, 1226]);

function easterSunday(year: number) {
  const century = Math.floor(year / 100);
  const a = year % 19;
  const b =
    (century -
      Math.floor(century / 4) -
      Math.floor((8 * century + 13) / 25) +
      19 * a +
      15) %
    30;
  const c =
    b -
    Math.floor(b / 28) *
      (1 - Math.floor(29 / (b + 1)) * Math.floor((21 - a) / 11));
  const weekday =
    (year + Math.floor(year / 4) + c + 2 - century + Math.floor(century / 4)) %
    7;
  return Date.UTC(year, 2, 28 + c - weekday);
}

/** When the shop works. Times are minutes after midnight, and closed days go
 *  on top of weekends and public holidays. */
export type Calendar = {
  opens: number;
  closes: number;
  closed: { from: string; to: string }[];
};
export const usualHours: Calendar = { opens: 480, closes: 960, closed: [] };

function workingDay(midnight: number, { closed }: Calendar) {
  const date = new Date(midnight);
  const iso = date.toISOString().slice(0, 10);
  if (closed.some(({ from, to }) => from <= iso && iso <= to)) return false;
  if (date.getUTCDay() === 0 || date.getUTCDay() === 6) return false;
  const year = date.getUTCFullYear();
  const key = (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
  if (holidays.has(key) || (year !== 2026 && (key === 508 || key === 915)))
    return false;
  const easter = easterSunday(year);
  return midnight !== easter - 2 * day && midnight !== easter + day;
}

function local(ms: number) {
  return DateTime.fromMillis(ms, { zone })
    .toUTC(0, { keepLocalTime: true })
    .toMillis();
}

function* shifts(now: number, calendar: Calendar) {
  const end = local(now);
  for (let date = Math.floor(end / day) * day; date > 0; date -= day) {
    if (!workingDay(date, calendar)) continue;
    const open = date + calendar.opens * minute;
    const close = Math.min(end, date + calendar.closes * minute);
    if (open < close) yield { open, close };
  }
}

function instant(wall: number) {
  return DateTime.fromMillis(wall, { zone: "utc" })
    .setZone(zone, { keepLocalTime: true })
    .toMillis();
}

/** Whether the shop works right now, and when that changes next. */
export function workingHours(now: number, calendar = usualHours) {
  const wall = local(now);
  for (let date = Math.floor(wall / day) * day; ; date += day) {
    if (!workingDay(date, calendar)) continue;
    const start = date + calendar.opens * minute;
    const end = date + calendar.closes * minute;
    if (wall < start) return { open: false, change: instant(start) };
    if (wall < end) return { open: true, change: instant(end) };
  }
}

export function businessCutoff(
  now: number,
  hours: number,
  calendar = usualHours,
) {
  if (!hours) return now;
  let left = hours * hour;
  for (const { open, close } of shifts(now, calendar)) {
    if (left <= close - open)
      return DateTime.fromMillis(close - left, { zone: "utc" })
        .setZone(zone, { keepLocalTime: true })
        .toMillis();
    left -= close - open;
  }
  return 0;
}

export function businessMinutes(
  since: number,
  now: number,
  calendar = usualHours,
) {
  const start = local(since);
  let duration = 0;
  for (const { open, close } of shifts(now, calendar)) {
    if (close <= start) break;
    duration += close - Math.max(start, open);
    if (open <= start) break;
  }
  return Math.floor(duration / 60000);
}

export { stages };
export const receiptHours = 6;
export type Stage = (typeof stages)[number];

export type AttentionItem = {
  reason:
    | "bank"
    | "invoice"
    | "verteco"
    | "taxReport"
    | "customer"
    | "review"
    | "stage"
    | "reply"
    | "inbound"
    | "staffMail"
    | "customerMail";
  since: string;
  reference: string;
  href: string;
  orderId?: string;
  detail?: string;
};
/** The same problem keeps its key. Once something new happens to it, its time
 *  changes and it shows up again. */
export const attentionKey = (
  item: Pick<AttentionItem, "reason" | "orderId" | "reference" | "since">,
) => [item.reason, item.orderId ?? item.reference, item.since].join("|");

/** When the shop opens after today. */
export function nextOpening(now: number, calendar = usualHours) {
  const midnight = DateTime.fromMillis(now, { zone })
    .plus({ days: 1 })
    .startOf("day")
    .toMillis();
  const { open, change } = workingHours(midnight, calendar);
  return open ? midnight : change;
}

export type Sources = Record<
  | "orders"
  | "mail"
  | "bank"
  | "invoices"
  | "verteco"
  | "corrections"
  | "replies",
  AttentionItem[] | undefined
>;

export function stageLimits(
  setting?: string,
): Partial<Record<Stage, number>> | undefined {
  if (setting === undefined) return { new: 6, processed: 24 };
  const limits: Partial<Record<Stage, number>> = {};
  if (!setting) return;
  try {
    const value = JSON.parse(setting);
    for (const stage of stages) {
      if (!Object.hasOwn(value, stage)) continue;
      const hours = value[stage];
      if (!Number.isFinite(hours) || hours <= 0) return;
      limits[stage] = hours;
    }
  } catch {
    return;
  }
  return Object.keys(limits).length ? limits : undefined;
}

export function groupAttention(
  sources: Sources,
  reason: string,
  minHours: number,
  now: number,
  calendar = usualHours,
) {
  const cutoff = businessCutoff(now, minHours, calendar);
  const events = Object.values(sources)
    .flatMap((source) => source ?? [])
    .filter(
      (item) =>
        (!reason || item.reason === reason) && Date.parse(item.since) <= cutoff,
    )
    .sort(
      (a, b) =>
        Date.parse(a.since) - Date.parse(b.since) ||
        a.reference.localeCompare(b.reference),
    );
  const groups = new Map<string, AttentionItem[]>();
  events.forEach((item, index) => {
    const key = item.orderId ? "order:" + item.orderId : "unlinked:" + index;
    const items = groups.get(key);
    if (items) items.push(item);
    else groups.set(key, [item]);
  });
  return [...groups.values()];
}

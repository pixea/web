import { DateTime } from "luxon";
import { z } from "zod";
import { reconcileRefunds } from "./refunds/reconcile.ts";
import { importBooked } from "./transfers.ts";

const zone = "Europe/Bratislava";
export const fioCron = "* * * * *";

type Config = {
  DB: D1Database;
  PIXEA_ENVIRONMENT?: string;
  PIXEA_FIO_TOKEN?: string;
  PIXEA_IBAN?: string;
  PIXEA_FIO_MODE?: string;
};

const value = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (x) => (x && typeof x === "object" && "value" in x ? x.value : undefined),
    schema,
  );
const optionalText = value(z.string().max(4096)).nullish();
const movement = z.object({
  column22: value(
    z
      .union([z.int().positive(), z.string().regex(/^\d{1,20}$/)])
      .transform(String),
  ),
  column0: value(z.union([z.int().positive(), z.string()])),
  column1: value(z.number()),
  column14: value(
    z
      .string()
      .trim()
      .regex(/^[A-Z]{3}$/),
  ),
  column5: value(
    z.union([z.string(), z.int().nonnegative()]).transform(String),
  ).nullish(),
  column2: z.unknown().optional(),
  column25: z.unknown().optional(),
  column10: z.unknown().optional(),
  column16: optionalText,
  column27: optionalText,
});
const statement = z.object({
  accountStatement: z.object({
    info: z.object({ iban: z.string(), currency: z.literal("EUR") }),
    transactionList: z.object({
      transaction: z.array(movement).max(5000).nullable(),
    }),
  }),
});

export function fioCredentials(
  env: Omit<Config, "DB"> & Record<string, unknown>,
) {
  const token = env.PIXEA_FIO_TOKEN?.trim();
  const iban = env.PIXEA_IBAN?.replace(/\s/g, "").toUpperCase();
  if (
    env.PIXEA_ENVIRONMENT !== "production" ||
    !token ||
    !iban ||
    !/^[A-Za-z0-9_-]{64}$/.test(token) ||
    !/^SK\d{2}8330\d{16}$/.test(iban) ||
    BigInt(iban.slice(4) + "2820" + iban.slice(2, 4)) % BigInt(97) !== BigInt(1)
  )
    return;
  return { iban, token };
}

export async function reserveFio(db: D1Database, now: number) {
  const { meta } = await db
    .prepare(
      `INSERT INTO bankSync(source,cursor,lastSync) VALUES ('fio:request','busy',?)
    ON CONFLICT(source) DO UPDATE SET lastSync=excluded.lastSync WHERE bankSync.lastSync<=?`,
    )
    .bind(new Date(now).toISOString(), new Date(now - 31000).toISOString())
    .run();
  return meta.changes === 1;
}

function refundReference(row: z.infer<typeof movement>) {
  const comment = optionalText.safeParse(row.column25);
  const target = optionalText.safeParse(row.column2);
  if (!comment.success || !target.success) return;
  const number = comment.data?.trim().match(/^Pixea (PX-D-\d{4}-\d{6})$/)?.[1];
  const iban = target.data?.replace(/ /g, "").toUpperCase();
  if (number && iban && /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban))
    return { number, iban };
}

function readEntry(row: z.infer<typeof movement>, from: string, to: string) {
  const date = row.column0;
  const booked =
    typeof date === "number"
      ? DateTime.fromMillis(date, { zone })
      : DateTime.fromISO(
          date.replace(/^(\d{4}-\d\d-\d\d)([+-]\d\d:?\d\d)$/, "$1T00:00:00$2"),
          { zone },
        );
  const day = booked.toISODate();
  const cents = Math.round(row.column1 * 100);
  if (
    !day ||
    day < from ||
    day > to ||
    !Number.isSafeInteger(cents) ||
    Math.abs(cents - row.column1 * 100) > 0.00001
  )
    throw Error("Invalid bank movement");
  const symbol = row.column5?.trim();
  const refund = cents < 0 ? refundReference(row) : undefined;
  return {
    id: row.column22,
    sender:
      optionalText.safeParse(row.column10).data?.trim().slice(0, 140) || null,
    refund,
    booked: booked.toJSDate().toISOString(),
    dayEnd: booked.endOf("day").toJSDate().toISOString(),
    cents,
    currency: row.column14,
    reference:
      symbol && /^\d{1,10}$/.test(symbol) ? symbol.padStart(10, "0") : null,
    mentionsShop: [row.column16, row.column27].some(
      (text) => text && /\bpixea\b/i.test(text),
    ),
  };
}

async function relevant(
  db: D1Database,
  entries: ReturnType<typeof readEntry>[],
) {
  const refs = [
    ...new Set(entries.flatMap((e) => (e.reference ? [e.reference] : []))),
  ];
  const known = new Set<string>();
  for (let i = 0; i < refs.length; i += 90) {
    const chunk = refs.slice(i, i + 90);
    const orders = await db
      .prepare(
        `SELECT reference FROM "order" WHERE reference IN (${chunk.map(() => "?").join(",")}) AND snapshot IS NOT NULL`,
      )
      .bind(...chunk)
      .all<{ reference: string }>();
    for (const order of orders.results) known.add(order.reference);
  }
  const seen = new Set<string>();
  const repeated = new Set<string>();
  const ids = new Set<string>();
  const filtered = entries.filter((item) => {
    if (ids.has(item.id)) throw Error("Duplicate movement ID");
    ids.add(item.id);
    if (!item.cents) return false;
    if (!item.reference || !known.has(item.reference))
      return item.cents > 0 && item.mentionsShop;
    if (seen.has(item.reference)) repeated.add(item.reference);
    seen.add(item.reference);
    return true;
  });
  return filtered.map((item) => ({
    ...item,
    ambiguous: item.reference != null && repeated.has(item.reference),
  }));
}

export async function syncFio(
  env: Config,
  now = Date.now(),
  send: typeof fetch = fetch,
  /** Somebody is waiting for it, so a quiet hour does not matter. */
  asked = false,
) {
  const credentials = fioCredentials(env);
  if (!credentials) return "off";
  const { iban, token } = credentials,
    db = env.DB;
  try {
    const today = DateTime.fromMillis(now, { zone }).startOf("day");
    const to = today.toISODate()!;
    const connected = await db
      .prepare("SELECT lastSync FROM bankSync WHERE source='fio:verified'")
      .first<string>("lastSync");
    const active = !!connected && env.PIXEA_FIO_MODE === "match";
    if (!active && connected && Date.parse(connected) > now - 86400000)
      return "idle";
    const previous = active
      ? await db
          .prepare("SELECT lastSync FROM bankSync WHERE source='fio:complete'")
          .first<string>("lastSync")
      : null;
    let from = to;
    if (active) {
      const oldest = await db
        .prepare(
          `SELECT min(created) AS since FROM "order"
        WHERE status IN ('new','processed','prepared','delivery') AND paid=0 AND cancelledAt IS NULL
        AND reference IS NOT NULL AND json_extract(snapshot,'$.checkout.payment')='transfer'`,
        )
        .first<string>("since");
      if (!asked && !oldest && previous && Date.parse(previous) > now - 3600000)
        return "idle";
      const start = previous ?? oldest;
      if (start) {
        const date = DateTime.fromISO(start, { zone })
          .startOf("day")
          .minus({ days: 1 });
        if (!date.isValid || date < today.minus({ days: 88 }) || date > today)
          return "needs-review";
        from = date.toISODate()!;
      }
    }
    if (!(await reserveFio(db, now))) return "busy";
    const reply = await send(
      `https://fioapi.fio.cz/v1/rest/periods/${token}/${from}/${to}/transactions.json`,
      {
        method: "GET",
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      },
    );
    if (!reply.ok) return "unavailable";
    const {
      accountStatement: { info, transactionList },
    } = statement.parse(await reply.json());
    if (info.iban.replace(/\s/g, "").toUpperCase() !== iban) return "mismatch";
    if (active) {
      const entries = await relevant(
        db,
        (transactionList.transaction ?? []).map((r) => readEntry(r, from, to)),
      );
      if (entries.length > 270) return "needs-review";
      let after =
        (await db
          .prepare("SELECT cursor FROM bankSync WHERE source='fio'")
          .first<string>("cursor")) ?? "";
      for (let i = 0; i < entries.length; i += 30) {
        const cursor = crypto.randomUUID();
        if (
          !(await importBooked(db, {
            source: "fio",
            after,
            cursor,
            movements: entries.slice(i, i + 30),
            iban,
          }))
        )
          return "busy";
        after = cursor;
      }
      await reconcileRefunds(db, entries);
    }
    await db
      .prepare(
        `INSERT INTO bankSync(source,cursor,lastSync) VALUES(?, 'ok', ?)
      ON CONFLICT(source) DO UPDATE SET lastSync=excluded.lastSync`,
      )
      .bind(
        active ? "fio:complete" : "fio:verified",
        new Date(now).toISOString(),
      )
      .run();
    return active ? "synced" : "verified";
  } catch {
    return "unavailable";
  }
}

export async function pollFio(
  env: Config,
  now = Date.now(),
  send: typeof fetch = fetch,
  asked = false,
) {
  if (env.PIXEA_ENVIRONMENT !== "production" || !env.PIXEA_FIO_TOKEN)
    return "off";
  const result = await syncFio(env, now, send, asked);
  if (result === "idle" || result === "busy") return result;
  const status = result === "off" ? "configuration" : result;
  await env.DB.prepare(
    `INSERT INTO bankSync(source,cursor,lastSync) VALUES ('fio:status',?,?)
     ON CONFLICT(source) DO UPDATE SET lastSync=excluded.lastSync,cursor=excluded.cursor
     WHERE bankSync.cursor<>excluded.cursor`,
  )
    .bind(status, new Date(now).toISOString())
    .run();
  return status;
}

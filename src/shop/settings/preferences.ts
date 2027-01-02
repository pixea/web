import { z } from "zod";
import { stageLimits, usualHours } from "../attention.ts";

/* Settings admins change in Nastavenia. Each one is saved and kept in the
   history on its own, and has a default until somebody changes it. */

const day = z.iso.date();
const limit = z.int().min(1).max(240).nullable();
const message = z.object({
  sk: z.string().trim().max(400),
  en: z.string().trim().max(400),
});
export const mailStages = ["new", "processed", "prepared", "delivery"] as const;

export const preferences = {
  hours: z
    .object({
      opens: z.int().min(0).max(1439),
      closes: z.int().min(1).max(1440),
      closed: z
        .array(
          z
            .object({ from: day, to: day, note: z.string().trim().max(60) })
            .refine(
              ({ from, to }) =>
                from <= to && Date.parse(to) - Date.parse(from) < 366 * 864e5,
            ),
        )
        .max(40),
    })
    .refine(({ opens, closes }) => opens < closes),
  limits: z.object({
    new: limit,
    processed: limit,
    prepared: limit,
    delivery: limit,
  }),
  margin: z
    .object({ good: z.int().min(1).max(100), low: z.int().min(0).max(99) })
    .refine(({ good, low }) => low < good),
  payments: z
    .object({ transfer: z.boolean(), collection: z.boolean() })
    .refine(({ transfer, collection }) => transfer || collection),
  mails: z.record(z.enum(mailStages), message),
  /** The discount for letting us quote feedback. Zero offers none. */
  reward: z.object({ percent: z.int().min(0).max(20) }),
  /** Ready answers staff put into a message and finish by hand. */
  replies: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(60),
        sk: z.string().trim().min(1).max(1500),
        en: z.string().trim().max(1500),
      }),
    )
    .max(20),
} as const;
export type PreferenceKey = keyof typeof preferences;
export type Preferences = {
  [K in PreferenceKey]: z.infer<(typeof preferences)[K]>;
};
export const preferenceKeys = Object.keys(preferences) as PreferenceKey[];

/** Until admins change them, limits come from the environment. */
function fallback(): Preferences {
  const set = stageLimits(process.env.PIXEA_ATTENTION_HOURS);
  const hours = (stage: keyof NonNullable<typeof set>) => set?.[stage] ?? null;
  const empty = { sk: "", en: "" };
  return {
    hours: {
      opens: usualHours.opens,
      closes: usualHours.closes,
      closed: [],
    },
    limits: {
      new: hours("new"),
      processed: hours("processed"),
      prepared: hours("prepared"),
      delivery: hours("delivery"),
    },
    margin: { good: 60, low: 40 },
    payments: { transfer: true, collection: true },
    mails: { new: empty, processed: empty, prepared: empty, delivery: empty },
    reward: { percent: 5 },
    replies: [],
  };
}

/** A value that can't be read falls back on its own, never with the rest. */
export async function readPreferences(db: D1Database): Promise<Preferences> {
  const values = fallback();
  try {
    const { results } = await db
      .prepare(
        "SELECT key,value FROM settingVersion WHERE id IN (SELECT max(id) FROM settingVersion GROUP BY key)",
      )
      .all<{ key: string; value: string }>();
    for (const { key, value } of results) {
      if (!Object.hasOwn(preferences, key)) continue;
      const parsed = preferences[key as PreferenceKey].safeParse(
        JSON.parse(value),
      );
      if (parsed.success) Object.assign(values, { [key]: parsed.data });
    }
  } catch {
    // The defaults keep the shop running while the table is being added.
  }
  return values;
}

/** Stage limits in the form the checks use, or nothing when all are off. */
export function activeLimits({ limits }: Preferences) {
  const entries = Object.entries(limits).filter(([, hours]) => hours);
  return entries.length
    ? (Object.fromEntries(entries) as Partial<
        Record<keyof Preferences["limits"], number>
      >)
    : undefined;
}

export type Level = "good" | "middle" | "low";
export const marginLevel = (
  ratio: number,
  { good, low }: Preferences["margin"],
): Level =>
  ratio * 100 >= good ? "good" : ratio * 100 < low ? "low" : "middle";

/** Nothing is saved when somebody else has changed the key since. */
export async function savePreference<K extends PreferenceKey>(
  db: D1Database,
  key: K,
  input: unknown,
  seen: number,
  userId: string,
  now = Date.now(),
): Promise<"saved" | "invalid" | "changed"> {
  const parsed = Object.hasOwn(preferences, key)
    ? preferences[key].safeParse(input)
    : undefined;
  if (!parsed?.success) return "invalid";
  const { meta } = await db
    .prepare(
      `INSERT INTO settingVersion(key,value,changedBy,changedAt)
      SELECT ?1,?2,?3,?4 WHERE coalesce((SELECT max(id) FROM settingVersion WHERE key=?1),0)=?5`,
    )
    .bind(key, JSON.stringify(parsed.data), userId, now, seen)
    .run();
  return meta.changes === 1 ? "saved" : "changed";
}

export type Change = {
  id: number;
  key: PreferenceKey;
  value: unknown;
  previous: unknown;
  changedAt: number;
  changedBy: string | null;
};

export async function preferenceHistory(db: D1Database) {
  try {
    const { results } = await db
      .prepare(
        `SELECT s.id,s.key,s.value,s.changedAt,coalesce(u.name,u.email) changedBy,
          (SELECT p.value FROM settingVersion p WHERE p.key=s.key AND p.id<s.id ORDER BY p.id DESC LIMIT 1) previous
        FROM settingVersion s LEFT JOIN user u ON u.id=s.changedBy ORDER BY s.id DESC LIMIT 100`,
      )
      .all<Omit<Change, "value" | "previous"> & Record<string, string>>();
    return results.map((row): Change => ({
      ...row,
      value: JSON.parse(row.value),
      previous: row.previous ? JSON.parse(row.previous) : null,
    }));
  } catch {
    return [];
  }
}

export const revisionOf = (history: Change[], key: PreferenceKey) =>
  history.find((change) => change.key === key)?.id ?? 0;

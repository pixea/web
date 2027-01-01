import type { Locales } from "@/i18n/locales";
import { permitted } from "./rewards.ts";

/* What customers write about, and what the discount for it brings. */

export const topics = [
  "print",
  "delivery",
  "packaging",
  "service",
  "price",
  "website",
  "other",
] as const;
export type Topic = (typeof topics)[number];
export type Label = { topic: Topic; mood: "praise" | "criticism" };

// Starts of words without accents, so they cover the endings.
const words: Record<Exclude<Topic, "other">, string> = {
  print:
    "farb|tlac|vytlac|kvalit|papier|ostr|tmav|bled|svetl|rozmaz|colou?r|print quality|quality|paper|sharp|dark|blurr",
  delivery:
    "doruc|dodan|dodav|kurier|zasielk|mesk|neskor|rychl|cakal|dorazi|prisl|packet|zasielkovn|deliver|shipping|courier|late|fast|quick|arriv|wait|parcel",
  packaging: "balen|zabal|obal|krabic|pokrc|ohnut|poskod|pack|box|bent|damag",
  service:
    "komunik|ochot|podpor|telefon|odpoved|pristup|mil[aiye]|ludi|personal|support|staff|service|helpful|friendly|repl(?:y|ied)",
  price: "cen[auyeo]|drah|lacn|postovn|price|expensiv|cheap|cost",
  website:
    "strank|web|objednavan|nahrava|aplikaci|kosik|pokladn|website|upload|ordering|checkout|app\\b",
};
// A product on its own says something about the print. "The panel came late"
// is about the delivery only.
const goods =
  "fotk|fotiek|fotograf|obraz|platn|panel|print|photo|picture|canvas";
const bad =
  "\\bzl[yaeoiu]|nespokojn|sklam|pokazen|poskod|pokrc|ohnut|rozmaz|neskor|mesk|tmavs|bleds|bohuzial|skoda|chyb[aiyu]|nefung|nepris|neospre|nekvalit|drah|pomal|dlho|problem|horsi|krive|bad|poor|disappoint|damag|bent|blurr|late\\b|slow|darker|paler|unfortunately|broken|missing|wrong|expensive|problem|worse|not (?:good|happy|great|sharp)|never arriv";
const good =
  "krasn|skvel|super|vyborn|perfekt|spokojn|dakuj|odporuc|rychl|pekn|uzasn|nadhern|paci|ochot|prijemn|dobr|presn|pevn|lacn|great|beautiful|lovely|excellent|perfect|happy|thank|recommend|fast|quick|nice|love|amazing|friendly|good|sturdy";
const starts = (list: string) => new RegExp(`(?:^|[^a-z])(?:${list})`);
const patterns = Object.entries(words).map(
  ([topic, list]) => [topic as Topic, starts(list)] as const,
);
const goodsWords = starts(goods);
const badWords = starts(bad);
const goodWords = starts(good);
// "Not bad" and "wasn't good" turn the meaning around.
const turned =
  /(?:^|[^a-z])(?:nie (?:je|su|bol[aoi]?|som)(?: [a-z]+)?|ne(?=dobr|pekn|presn|spokojn|ochot|prijemn))/;

/** A first guess from the words used. Staff can correct every label. */
export function suggestLabels(text: string): Label[] {
  const found = new Map<Topic, Label["mood"]>();
  let overall: Label["mood"] | undefined;
  const clauses = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[.!?;\n]+|,\s*|\s(?:ale|no|avsak|but|however|although)\s/);
  for (const clause of clauses) {
    const mood = badWords.test(clause)
      ? "criticism"
      : goodWords.test(clause)
        ? turned.test(clause)
          ? "criticism"
          : "praise"
        : undefined;
    if (!mood) continue;
    if (overall !== "criticism") overall = mood;
    const about = patterns.flatMap(([topic, pattern]) =>
      pattern.test(clause) ? [topic] : [],
    );
    if (!about.length && goodsWords.test(clause)) about.push("print");
    for (const topic of about)
      // One complaint matters more than any praise for the same thing.
      if (found.get(topic) !== "criticism") found.set(topic, mood);
  }
  if (!found.size && overall) return [{ topic: "other", mood: overall }];
  return topics
    .filter((topic) => found.has(topic))
    .map((topic) => ({ topic, mood: found.get(topic)! }));
}

export const moodOf = (labels: Label[]) =>
  labels.some(({ mood }) => mood === "criticism")
    ? "criticism"
    : labels.length
      ? "praise"
      : undefined;

type Row = {
  orderId: string;
  reference: string;
  created: string;
  response: string;
  language: Locales;
  labels: string | null;
  products: string;
  allowed: number;
  consentedAt: string | null;
  withdrawnAt: string | null;
  excerpt: string | null;
  publishedAt: string | null;
  hiddenAt: string | null;
  revision: number | null;
  answered: number;
  percent: number | null;
  redeemedBy: string | null;
  redeemedReference: string | null;
};
export type Entry = Omit<
  Row,
  "labels" | "products" | "allowed" | "answered" | "redeemedReference"
> & {
  labels: Label[];
  /** Staff have checked the labels. */
  checked: boolean;
  products: { id: string; name: Record<Locales, string> }[];
  /** Waits for the decision whether to publish it. */
  pending: boolean;
  state: "pending" | "published" | "private";
  /** We wrote to the customer about this order afterwards. */
  answered: boolean;
  redeemedReference: string | null;
};

export async function feedbackEntries(
  db: D1Database,
  since = "",
): Promise<Entry[]> {
  const { results } = await db
    .prepare(
      `SELECT f.orderId,o.reference,f.created,f.response,
        coalesce(p.locale,json_extract(o.snapshot,'$.locale'),'sk') language,l.labels,
        (SELECT json_group_array(json_object('id',json_extract(s.value,'$.item.productId'),
          'name',json(json_extract(s.value,'$.name')))) FROM json_each(o.snapshot,'$.lines') s) products,
        coalesce(${permitted},0) allowed,p.consentedAt,p.withdrawnAt,p.excerpt,p.publishedAt,p.hiddenAt,p.revision,
        EXISTS (SELECT 1 FROM outbox q WHERE q.orderId=f.orderId AND q.staff=0
          AND q.note IS NOT NULL AND q.created>f.created) answered,
        f.percent,f.redeemedBy,r.reference redeemedReference
      FROM feedback f JOIN "order" o ON o.id=f.orderId
      LEFT JOIN feedbackPublication p ON p.orderId=f.orderId
      LEFT JOIN feedbackLabel l ON l.orderId=f.orderId
      LEFT JOIN "order" r ON r.id=f.redeemedBy
      WHERE f.created>=? ORDER BY f.created DESC,f.orderId LIMIT 5000`,
    )
    .bind(since)
    .all<Row>();
  return results.map(({ allowed, products, labels, answered, ...row }) => {
    const live = !!allowed && !row.withdrawnAt && !row.hiddenAt;
    const pending = live && !row.excerpt;
    const seen = new Set<string>();
    return {
      ...row,
      answered: !!answered,
      checked: labels !== null,
      labels: labels ? JSON.parse(labels) : suggestLabels(row.response),
      products: (JSON.parse(products) as Entry["products"]).filter(
        ({ id, name }) => {
          const key = id ?? JSON.stringify(name);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        },
      ),
      pending,
      state: pending ? "pending" : live ? "published" : "private",
    };
  });
}

/** Counts per topic and per product, most criticised first. */
export function summarize(entries: Entry[]) {
  const count = () => ({ praise: 0, criticism: 0, total: 0 });
  const byTopic = new Map<Topic, ReturnType<typeof count>>();
  const byProduct = new Map<
    string,
    ReturnType<typeof count> & {
      name: Record<Locales, string>;
      topics: Map<string, number>;
    }
  >();
  const pairs = new Map<
    string,
    { productId: string; topic: Topic; count: number }
  >();
  for (const { labels, products } of entries) {
    for (const { topic, mood } of labels) {
      const entry = byTopic.get(topic) ?? count();
      entry[mood]++;
      entry.total++;
      byTopic.set(topic, entry);
    }
    const mood = moodOf(labels);
    for (const { id, name } of products) {
      const entry = byProduct.get(id) ?? {
        ...count(),
        name,
        topics: new Map<string, number>(),
      };
      entry.total++;
      if (mood) entry[mood]++;
      for (const label of labels)
        entry.topics.set(label.topic, (entry.topics.get(label.topic) ?? 0) + 1);
      byProduct.set(id, entry);
      for (const label of labels) {
        if (label.mood !== "criticism" || label.topic === "other") continue;
        const key = id + "\n" + label.topic;
        const pair = pairs.get(key) ?? {
          productId: id,
          topic: label.topic,
          count: 0,
        };
        pair.count++;
        pairs.set(key, pair);
      }
    }
  }
  const criticised = entries.filter(
    ({ labels }) => moodOf(labels) === "criticism",
  );
  return {
    total: entries.length,
    criticised: criticised.length,
    happy: entries.filter(({ labels }) => moodOf(labels) === "praise").length,
    unanswered: criticised.filter(({ answered }) => !answered),
    topics: [...byTopic]
      .map(([topic, counts]) => ({ topic, ...counts }))
      .sort(
        (a, b) =>
          b.total - a.total ||
          topics.indexOf(a.topic) - topics.indexOf(b.topic),
      ),
    products: [...byProduct]
      .map(([id, { topics: list, ...rest }]) => ({
        id,
        ...rest,
        most: [...list].sort((a, b) => b[1] - a[1])[0]?.[0] as
          Topic | undefined,
      }))
      .sort((a, b) => b.total - a.total),
    /** The same complaint about the same product more than once. */
    repeated: [...pairs.values()]
      .filter((pair) => pair.count > 1)
      .sort((a, b) => b.count - a.count)[0],
  };
}

/** Orders delivered since then, whether or not anybody wrote about them. */
export const deliveredSince = async (db: D1Database, since: string) =>
  (await db
    .prepare(
      `SELECT count(DISTINCT o.id) n FROM "order" o JOIN outbox q ON q.orderId=o.id
      WHERE q.staff=0 AND q.status='delivered' AND o.status='delivered'
        AND o.cancelledAt IS NULL AND q.created>=?`,
    )
    .bind(since)
    .first<number>("n"))!;

/** What the orders that used a feedback discount brought and cost. */
export async function rewardResult(db: D1Database, since: string) {
  return (await db
    .prepare(
      `SELECT count(*) orders,coalesce(sum(coalesce(o.settledCents,o.total)),0) cents,
        coalesce(sum(json_extract(o.snapshot,'$.reward.cents')),0) cost,
        coalesce(sum(json_extract(o.snapshot,'$.reward.eligible')),0) eligible
      FROM feedback f JOIN "order" o ON o.id=f.redeemedBy
      WHERE o.cancelledAt IS NULL AND o.created>=?`,
    )
    .bind(since)
    .first<{
      orders: number;
      cents: number;
      cost: number;
      eligible: number;
    }>())!;
}

export function validLabels(input: unknown): input is Label[] {
  return (
    Array.isArray(input) &&
    input.length <= topics.length &&
    new Set(input.map((label) => label?.topic)).size === input.length &&
    input.every(
      (label) =>
        label &&
        topics.includes(label.topic) &&
        ["praise", "criticism"].includes(label.mood),
    )
  );
}

export async function saveLabels(
  db: D1Database,
  orderId: string,
  labels: Label[],
  userId: string,
  now = Date.now(),
) {
  const { meta } = await db
    .prepare(
      `INSERT INTO feedbackLabel(orderId,labels,changedBy,changedAt)
      SELECT orderId,?,?,? FROM feedback WHERE orderId=?
      ON CONFLICT(orderId) DO UPDATE SET labels=excluded.labels,
        changedBy=excluded.changedBy,changedAt=excluded.changedAt`,
    )
    .bind(
      JSON.stringify(labels.map(({ topic, mood }) => ({ topic, mood }))),
      userId,
      now,
      orderId,
    )
    .run();
  return meta.changes === 1;
}

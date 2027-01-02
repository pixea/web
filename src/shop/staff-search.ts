import type { Order } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import { orderFilter } from "./order-lookup.ts";
import { privateText } from "./message-history.ts";

/* One search over the whole admin: orders, people, messages and products. */

export type Found = {
  orders: {
    id: string;
    reference: string;
    name: string;
    status: Order["status"];
    cancelled: boolean;
    created: string;
    product: string;
    photo: boolean;
  }[];
  people: { id: string; name: string; email: string; orders: number }[];
  messages: {
    kind: "ticket" | "thread" | "check" | "mail";
    id: string;
    contact: string;
    body: string;
    created: string;
  }[];
  products: { id: string; name: string; active: boolean }[];
};

const limit = 5;
/** How far back names and message texts are read. Numbers, emails and phones
 *  have an index and reach everything. */
const recent = 3000;

export const foldText = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

// SQLite has no idea about accents, so the letters are replaced one by one.
const accents =
  "áa äa čc ďd ée ěe íi ĺl ľl ňn óo ôo öo őo ŕr řr šs ťt úu ůu üu űu ýy žz"
    .split(" ")
    .flatMap(([from, to]) => [
      [from, to],
      [from.toUpperCase(), to],
    ]);
const folded = (column: string) =>
  accents.reduce(
    (sql, [from, to]) => `replace(${sql},'${from}','${to}')`,
    `lower(coalesce(${column},''))`,
  );

/** Every word has to appear somewhere in the text. */
function matches(columns: string[], words: string[]) {
  const text = columns
    .map((column) => `coalesce(${column},'')`)
    .join("||' '||");
  return {
    sql: words.map(() => `instr(${folded(text)},?)>0`).join(" AND "),
    params: words,
  };
}

/** The part of a message around the words that were found. */
export function excerpt(body: string, words: string[], length = 120) {
  const text = body.replace(/\s+/g, " ").trim();
  if (text.length <= length) return text;
  // Folding keeps the length as long as every letter stays one letter.
  const plain = [...text].map((letter) => foldText(letter)[0] ?? " ").join("");
  const at = Math.max(0, ...words.map((word) => plain.indexOf(word)));
  const start = Math.max(0, Math.min(at - 30, text.length - length));
  return (
    (start ? "…" : "") +
    text.slice(start, start + length).trim() +
    (start + length < text.length ? "…" : "")
  );
}

export async function staffSearch(
  db: D1Database,
  input: string,
  locale: Locales,
  inbox: boolean,
): Promise<Found> {
  const none: Found = { orders: [], people: [], messages: [], products: [] };
  const words = foldText(input)
    .split(" ")
    .filter((word) => word !== "#")
    .slice(0, 6);
  const text = words.join(" ");
  const digits = /^#?(\d+)$/.exec(text)?.[1];
  if (input.length > 254 || (text.length < 2 && !digits)) return none;

  const exact = orderFilter(input);
  const name = matches(
    ["json_extract(o.snapshot,'$.checkout.recipient')", "o.email"],
    words,
  );
  const by = [
    {
      sql: `(o.rowid IN (SELECT rowid FROM "order" ORDER BY created DESC LIMIT ${recent}) AND ${name.sql})`,
      params: name.params,
    },
    ...(exact?.params.length ? [exact] : []),
    // The last digits are what people read out.
    ...(digits && digits.length > 2
      ? [{ sql: "instr(o.reference,?)>0", params: [digits] }]
      : []),
  ];
  const account = matches(["u.name", "u.company", "u.email"], words);
  const phone =
    digits && digits.length > 5
      ? "replace(replace(replace(replace(u.phone,' ',''),'+',''),'-',''),'/','') LIKE '%'||?"
      : "";
  const product = matches(["name"], words);
  const message = matches(["body"], words);
  const shared = inbox
    ? `UNION ALL SELECT CASE WHEN m.threadId IS NULL THEN 'check' ELSE 'thread' END,coalesce(m.threadId,m.id),
        t.contact,m.body,m.created FROM supportMessage m LEFT JOIN supportThread t ON t.id=m.threadId`
    : "";

  const [orders, people, messages, products] = await db.batch<
    Record<string, string | number | null>
  >([
    db
      .prepare(
        `SELECT o.id,o.reference,o.status,o.cancelledAt IS NOT NULL cancelled,o.created,o.email,
          json_extract(o.snapshot,'$.checkout.recipient') recipient,
          json_extract(o.snapshot,'$.lines[0].name.${locale === "sk" ? "sk" : "en"}') product,
          json_extract(o.snapshot,'$.lines[0].item.files.items[0].hasThumbnail')
            AND (o.photoHold OR o.photoExpires IS NULL OR o.photoExpires>${Date.now()}) photo
        FROM "order" o WHERE o.snapshot IS NOT NULL AND o.reference IS NOT NULL AND o.total IS NOT NULL
          AND (${by.map(({ sql }) => sql).join(" OR ")})
        ORDER BY o.created DESC,o.id DESC LIMIT ${limit}`,
      )
      .bind(...by.flatMap(({ params }) => params)),
    db
      .prepare(
        `SELECT u.id,u.name,u.email,
          (SELECT count(*) FROM "order" o WHERE o.userId=u.id AND o.snapshot IS NOT NULL) orders
        FROM user u WHERE (${account.sql})${phone && " OR " + phone}
        ORDER BY orders DESC,u.created DESC LIMIT ${limit}`,
      )
      .bind(...account.params, ...(phone ? [digits!.replace(/^0/, "")] : [])),
    db
      .prepare(
        `SELECT * FROM (
          SELECT CASE WHEN r.orderId IS NULL THEN 'check' ELSE 'ticket' END kind,coalesce(r.orderId,r.id) id,
            o.email contact,r.body,r.created FROM orderReply r LEFT JOIN "order" o ON o.id=r.orderId
          UNION ALL SELECT 'ticket',q.orderId,o.email,q.note,q.created
            FROM outbox q JOIN "order" o ON o.id=q.orderId WHERE q.staff=0 AND length(trim(q.note))>0
          UNION ALL SELECT 'mail',id,recipient,coalesce(subject,'')||' '||coalesce(note,''),created
            FROM directMail WHERE replyId IS NULL
          ${shared} ORDER BY created DESC LIMIT ${recent}
        ) WHERE ${message.sql} ORDER BY created DESC LIMIT ${limit * 3}`,
      )
      .bind(...message.params),
    db
      .prepare(
        `SELECT id,json_extract(name,'$.${locale === "sk" ? "sk" : "en"}') name,status='active' active
        FROM product WHERE ${product.sql} ORDER BY status='active' DESC,created DESC LIMIT ${limit}`,
      )
      .bind(...product.params),
  ]);
  const seen = new Set<string>();
  return {
    orders: orders.results.map((row) => ({
      id: String(row.id),
      reference: String(row.reference),
      name: String(row.recipient || row.email),
      status: row.status as Order["status"],
      cancelled: !!row.cancelled,
      created: String(row.created),
      product: String(row.product ?? ""),
      photo: !!row.photo,
    })),
    people: people.results.map((row) => ({
      id: String(row.id),
      name: String(row.name || row.email),
      email: String(row.email ?? ""),
      orders: Number(row.orders),
    })),
    messages: messages.results
      .filter(({ kind, id, body }) => {
        const key = `${kind} ${id}`;
        // One row per conversation, and never a sign-in code or a private link.
        if (seen.has(key) || privateText(String(body))) return false;
        seen.add(key);
        return true;
      })
      .slice(0, limit)
      .map((row) => ({
        kind: row.kind as Found["messages"][number]["kind"],
        id: String(row.id),
        contact: String(row.contact ?? ""),
        body: excerpt(String(row.body), words),
        created: String(row.created ?? ""),
      })),
    products: products.results.map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ""),
      active: !!row.active,
    })),
  };
}

/** Who a new message goes to, from an account or an order. */
export async function recipientOf(db: D1Database, id: string) {
  const row = await db
    .prepare(
      `SELECT email,coalesce(reminderLocale,'sk') locale FROM user WHERE id=?1 AND email IS NOT NULL
      UNION ALL SELECT email,coalesce(json_extract(snapshot,'$.locale'),'sk') FROM "order"
        WHERE id=?1 AND snapshot IS NOT NULL LIMIT 1`,
    )
    .bind(id)
    .first<{ email: string; locale: Locales }>();
  return row ?? undefined;
}

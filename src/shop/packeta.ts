import type { Destination, Snapshot } from "./model";

type Point = {
  id: string | number;
  country: string;
  displayFrontend: string;
  status: { statusId: string };
  name: string;
  zip: string;
  codAllowed?: string;
};
export function skPoints(data: Point[]): Destination[] {
  return data
    .filter(
      (p) =>
        p.country === "sk" &&
        String(p.displayFrontend) === "1" &&
        String(p.status?.statusId) === "1" &&
        /^\d+$/.test(String(p.id)) &&
        p.name,
    )
    .map((p) => ({
      id: String(p.id),
      label: [p.name, p.zip].filter(Boolean).join(", "),
      ...(String(p.codAllowed) === "0" && { noCod: true }),
    }));
}

export async function packetaPoints(key: string) {
  const points: Destination[] = [];
  // Fetch sequentially to bound peak Worker memory. Cache only the public fields.
  for (const type of ["branch", "box"]) {
    try {
      const cache = await caches.open("pixea-points-v1");
      const url = "https://pixea.sk/packeta-feed/sk/" + type;
      const cached = await cache.match(url);
      if (cached) {
        points.push(...(await cached.json<Destination[]>()));
        continue;
      }
      const res = await fetch(
        "https://pickup-point.api.packeta.com/v5/" +
          encodeURIComponent(key) +
          "/" +
          type +
          "/json?country=sk&lang=sk",
        { signal: AbortSignal.timeout(6000), redirect: "error" },
      );
      if (!res.ok) continue;
      const rows = skPoints(await res.json<Point[]>());
      points.push(...rows);
      await cache.put(
        url,
        Response.json(rows, {
          headers: { "Cache-Control": "public,max-age=3600" },
        }),
      );
    } catch {
      console.warn("Packeta point feed unavailable", type);
    }
  }
  return points.sort((a, b) => Number(a.id) - Number(b.id));
}

type Env = {
  DB: D1Database;
  PIXEA_ENVIRONMENT?: string;
  PACKETA_API_PASSWORD?: string;
  PACKETA_SENDER?: string;
  PACKETA_WEIGHT_KG?: string;
};
function escapeXml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
export function packetXml(
  snapshot: Snapshot,
  reference: string,
  password: string,
  sender: string,
  kg: number,
) {
  const c = snapshot.checkout;
  const [name, ...rest] = (c.recipient ?? "").trim().split(/\s+/);
  if (!name || !rest.length || !/^\d+$/.test(c.point) || !(kg > 0 && kg <= 15))
    throw Error("Invalid packet");
  const phone = c.phone.replace(/[^\d+]/g, "").replace(/^0(?=\d{9}$)/, "+421");
  const value = (snapshot.total / 100).toFixed(2);
  const fields = {
    number: reference,
    name,
    surname: rest.join(" "),
    email: c.email,
    phone,
    addressId: c.point,
    cod: c.payment === "collection" ? value : "0",
    value,
    currency: "EUR",
    weight: String(kg),
    eshop: sender,
  };
  return (
    "<createPacket><apiPassword>" +
    escapeXml(password) +
    "</apiPassword><packetAttributes>" +
    Object.entries(fields)
      .map(([k, v]) => "<" + k + ">" + escapeXml(v) + "</" + k + ">")
      .join("") +
    "</packetAttributes></createPacket>"
  );
}

// Only new checkouts with recipient details qualify. A unique claim survives
// overlapping bank imports and ambiguous responses. Never blindly replay a POST.
const eligible = `cancelledAt IS NULL AND status IN ('new','processed','prepared')
 AND json_extract(snapshot,'$.checkout.delivery')='zbox'
 AND json_extract(snapshot,'$.checkout.recipient') IS NOT NULL
 AND ((paid=1 AND settledCents=total AND json_extract(snapshot,'$.checkout.payment')='transfer')
 OR (paid=0 AND status IN ('processed','prepared') AND json_extract(snapshot,'$.checkout.payment')='collection'))
 AND NOT EXISTS (SELECT 1 FROM orderCorrection WHERE orderId="order".id AND submittedAt IS NULL)
 AND NOT EXISTS (SELECT 1 FROM packetaDraft WHERE orderId="order".id)`;
export async function runPacketa(env: Env) {
  const { DB: db, PACKETA_API_PASSWORD: password } = env;
  if (env.PIXEA_ENVIRONMENT !== "production" || !password) return;
  const sender = env.PACKETA_SENDER?.trim() || "pixea";
  const rows = await db
    .prepare(
      `SELECT id FROM "order" WHERE ${eligible} ORDER BY created LIMIT 5`,
    )
    .all<{ id: string }>();
  for (const { id } of rows.results) {
    const claimed = await db
      .prepare(
        `INSERT OR IGNORE INTO packetaDraft(orderId,state,created) SELECT id,'pending',? FROM "order" WHERE id=? AND ${eligible}`,
      )
      .bind(Date.now(), id)
      .run();
    if (!claimed.meta.changes) continue;
    let barcode: string | null = null;
    let state = "review";
    try {
      const row = await db
        .prepare('SELECT reference,snapshot FROM "order" WHERE id=?')
        .bind(id)
        .first<{ reference: string; snapshot: string }>();
      if (!row) continue;
      const body = packetXml(
        JSON.parse(row.snapshot),
        row.reference,
        password,
        sender,
        Number(env.PACKETA_WEIGHT_KG ?? 1),
      );
      const response = await fetch("https://www.zasilkovna.cz/api/rest", {
        method: "POST",
        headers: { "Content-Type": "application/xml; charset=utf-8" },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(7000),
      });
      const xml = await response.text();
      if (response.ok && /<status>\s*ok\s*<\/status>/.test(xml)) {
        barcode = xml.match(/<barcode>\s*(Z\d+)\s*<\/barcode>/)?.[1] ?? null;
        if (barcode) state = "created";
      }
    } catch {
      console.warn("Packeta submission needs review");
    }
    await db
      .prepare("UPDATE packetaDraft SET state=?,barcode=? WHERE orderId=?")
      .bind(state, barcode, id)
      .run();
  }
}

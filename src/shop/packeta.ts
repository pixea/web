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
        p.country?.toLowerCase() === "sk" &&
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

class FeedError extends Error {}

async function livePoints(key: string, type: string) {
  const res = await fetch(
    "https://pickup-point.api.packeta.com/v5/" +
      encodeURIComponent(key.trim()) +
      "/" +
      type +
      "/json?country=sk&lang=sk",
    { signal: AbortSignal.timeout(12000), redirect: "manual" },
  );
  if (!res.ok) throw new FeedError(type + "-http-" + res.status);
  return skPoints(await res.json<Point[]>());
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
      const rows = await livePoints(key, type);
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
  PACKETA_API_KEY?: string;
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
  snapshot: {
    total: number;
    checkout: Pick<
      Snapshot["checkout"],
      "recipient" | "phone" | "email" | "point" | "payment"
    >;
  },
  reference: string,
  password: string,
  sender: string,
  kg: number,
  method: "createPacket" | "packetAttributesValid" = "createPacket",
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
    ...(c.payment === "collection" && { cod: value }),
    value,
    currency: "EUR",
    weight: String(kg),
    eshop: sender,
  };
  return (
    "<" +
    method +
    "><apiPassword>" +
    escapeXml(password) +
    "</apiPassword><packetAttributes>" +
    Object.entries(fields)
      .map(([k, v]) => "<" + k + ">" + escapeXml(v) + "</" + k + ">")
      .join("") +
    "</packetAttributes></" +
    method +
    ">"
  );
}

/** Labels of registered packets, four to an A4 sheet. Packeta answers with a
 *  PDF in base64. A packet's id is its barcode without the Z. */
export async function packetLabels(barcodes: string[], password: string) {
  const ids = barcodes.map((code) => /^Z(\d+)$/.exec(code)?.[1]);
  if (!ids.length || ids.some((id) => !id)) throw Error("Invalid barcode");
  const response = await fetch("https://www.zasilkovna.cz/api/rest", {
    method: "POST",
    headers: { "Content-Type": "application/xml; charset=utf-8" },
    body:
      "<packetsLabelsPdf><apiPassword>" +
      escapeXml(password) +
      "</apiPassword><packetIds>" +
      ids.map((id) => "<id>" + id + "</id>").join("") +
      "</packetIds><format>A6 on A4</format><offset>0</offset></packetsLabelsPdf>",
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });
  const xml = await response.text();
  const pdf = xml.match(/<result>\s*([A-Za-z0-9+/=\s]+?)\s*<\/result>/)?.[1];
  if (!response.ok || !/<status>\s*ok\s*<\/status>/.test(xml) || !pdf)
    throw Error("Labels unavailable");
  const bytes = Uint8Array.from(atob(pdf.replace(/\s/g, "")), (c) =>
    c.charCodeAt(0),
  );
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-")
    throw Error("Labels unavailable");
  return bytes;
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
  if (env.PACKETA_API_KEY)
    await checkConnection(db, env.PACKETA_API_KEY, password, sender).catch(() =>
      console.warn("Packeta check failed"),
    );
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
        redirect: "manual",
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

// An operator can request a fresh check through D1. No public endpoint,
// order data, customer notifications or createPacket calls are involved.
async function checkConnection(
  db: D1Database,
  key: string,
  password: string,
  sender: string,
) {
  if (
    !(await db
      .prepare("SELECT id FROM packetaCheck WHERE id=1 AND state='requested'")
      .first())
  )
    return;
  const claimed = await db
    .prepare(
      "UPDATE packetaCheck SET state='checking' WHERE id=1 AND state='requested'",
    )
    .run();
  if (!claimed.meta.changes) return;
  let state = "feed-error",
    branches = 0,
    boxes = 0;
  try {
    const points = await livePoints(key, "branch");
    branches = points.length;
    const lockers = await livePoints(key, "box");
    boxes = lockers.length;
    state = "validation-error";
    const results = [];
    for (const group of [points, lockers]) {
      if (!group.length) {
        results.push("empty");
        continue;
      }
      let result = await validatePoint(group[0].id, password, sender);
      if (result === "addressId" && group.length > 1)
        result = await validatePoint(group[1].id, password, sender);
      results.push(result);
    }
    state = results.every((v) => v === "valid")
      ? "valid"
      : "branch:" + results[0] + ",box:" + results[1];
    if (state !== "valid") {
      // Distinguish account approval and sender setup from authentication.
      const res = await fetch("https://www.zasilkovna.cz/api/rest", {
        method: "POST",
        headers: { "Content-Type": "application/xml; charset=utf-8" },
        body:
          "<senderGetReturnRouting><apiPassword>" +
          escapeXml(password) +
          "</apiPassword><senderLabel>" +
          escapeXml(sender) +
          "</senderLabel></senderGetReturnRouting>",
        redirect: "manual",
        signal: AbortSignal.timeout(7000),
      });
      const xml = await res.text();
      const routing =
        res.ok && /<status>\s*ok\s*<\/status>/.test(xml)
          ? "valid"
          : /SenderNotExists/i.test(xml)
            ? "unknown"
            : /IncorrectApiPasswordFault/i.test(xml)
              ? "authentication-error"
              : "unavailable";
      state += ",sender:" + routing;
    }
  } catch (error) {
    if (error instanceof FeedError) state = error.message;
  }
  await db
    .prepare(
      "UPDATE packetaCheck SET state=?,branches=?,boxes=?,checkedAt=? WHERE id=1 AND state='checking'",
    )
    .bind(state, branches, boxes, Date.now())
    .run();
}

// Only persist known field names. Carrier messages may contain request values.
async function validatePoint(id: string, password: string, sender: string) {
  const body = packetXml(
    {
      total: 1000,
      checkout: {
        recipient: "Jan Novak",
        phone: "+421905123456",
        email: "example@packetatest.com",
        payment: "transfer",
        point: id,
      },
    },
    String(Date.now()).slice(-10),
    password,
    sender,
    1,
    "packetAttributesValid",
  );
  const res = await fetch("https://www.zasilkovna.cz/api/rest", {
    method: "POST",
    headers: { "Content-Type": "application/xml; charset=utf-8" },
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(7000),
  });
  const xml = await res.text();
  if (res.ok && /<status>\s*ok\s*<\/status>/.test(xml)) return "valid";
  if (
    /IncorrectApiPasswordFault|AuthenticationFault|WrongPassword|InvalidPassword/i.test(
      xml,
    )
  )
    return "authentication-error";
  if (/PacketAttributesFault/i.test(xml)) {
    if (
      /account is not approved|účet není schválen|účet nie je schválen/i.test(
        xml,
      )
    )
      return "account-unapproved";
    if (/sender is not given/i.test(xml)) return "sender-missing";
    const fields = [
      ...xml
        .replaceAll("<![CDATA[", "")
        .replaceAll("]]>", "")
        .matchAll(
          /<name>\s*(number|name|surname|email|phone|addressId|address_id|branch_id|cod|value|currency|weight|eshop|size|sender|eshop_id|user_id|sender_id|barcode|client_id|country_id|currency_id|address|branch|client|user)\s*<\/name>/g,
        ),
    ].map((m) => m[1]);
    return fields.join("+") || "attributes-error";
  }
  return "http-" + res.status;
}

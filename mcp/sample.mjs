// Disposable fixtures for tests and the local stdio demo. Never use live bindings.
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../src/db/schema.ts";

export const print = {
  status: "active",
  id: "a",
  name: { en: "Photo", sk: "Fotografia" },
  slug: { en: "photo", sk: "foto" },
  size: { options: [{ dimensions: [100, 150] }] },
  files: { piecePerFile: true, max: 4 },
  pricing: {
    formula: "files.totalPieces * 0.21",
    privateNote: "never displayed",
  },
  configuration: [],
};

export function sampleGrant(audience, id = audience) {
  return {
    connectionId: "demo-" + id,
    audience,
    user: {
      id,
      verified: true,
      roles:
        audience === "staff"
          ? ["customer", "admin"]
          : audience === "professionals"
            ? ["customer", "photographer"]
            : ["customer"],
    },
    scopes: {
      customer: [],
      professionals: ["galleries:read"],
      staff: ["orders:read"],
    }[audience],
    expiresAt: Date.now() + 3600000,
  };
}

export async function sampleShop() {
  const local = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      host: "127.0.0.1",
      cf: false,
      script:
        "export default { fetch() { return new Response(null, {status:404}) } }",
      d1Databases: ["DB"],
    }),
  );
  const close = () => local.dispose();
  try {
    const d1 = await local.getD1Database("DB");
    const dir = new URL("../drizzle/d1/", import.meta.url);
    for (const file of readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      const sql = readFileSync(new URL(file, dir), "utf8");
      for (const statement of sql.split("--> statement-breakpoint")) {
        if (statement.trim()) await d1.prepare(statement).run();
      }
    }
    const db = drizzle(d1, { schema });
    await db
      .insert(schema.products)
      .values([print, { ...print, id: "b", status: "draft" }]);
    await db.insert(schema.users).values(
      ["professionals", "other", "staff"].map((id) => ({
        id,
        roles:
          id === "staff" ? ["customer", "admin"] : ["customer", "photographer"],
        emailVerified: new Date(),
      })),
    );
    await db.insert(schema.photographers).values(
      ["professionals", "other"].map((userId) => ({
        userId,
        logo: "private-logo",
      })),
    );
    const photographerId = "professionals";
    await db.insert(schema.galleries).values([
      { id: "g1", photographerId, title: "Winter", created: "2026-03-01" },
      {
        id: "g2",
        photographerId,
        title: "Spring",
        created: "2026-02-01",
        share: "private-secret",
        host: "private.example.invalid",
        expiresAt: Date.now() + 86400000,
      },
      {
        id: "g3",
        photographerId,
        title: "Summer",
        created: "2026-01-01",
        share: "expired-secret",
        expiresAt: Date.now() - 1,
      },
      { id: "g4", photographerId: "other", title: "Other studio" },
    ]);
    await db.insert(schema.orders).values(
      ["new", "processed", "delivered", "new"].map((status, i) => ({
        id: "order-" + i,
        status,
        reference: String(123 + i).padStart(10, "0"),
        email: "private@example.invalid",
        total: 145,
        paid: i === 1,
        cancelledAt: i === 3 ? 100 : null,
        snapshot: { checkout: { payment: "transfer" } },
      })),
    );
    return { db, close };
  } catch (error) {
    await close();
    throw error;
  }
}

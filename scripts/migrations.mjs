import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import journal from "../drizzle/d1/meta/_journal.json" with { type: "json" };
import automatic from "../infra/automatic-migrations.json" with { type: "json" };

const schema = `SELECT type, name, sql FROM sqlite_schema
  WHERE sql IS NOT NULL AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*'
  AND name <> 'd1_migrations' ORDER BY type, name`;

export function migrations() {
  const dir = "drizzle/d1";
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const names = journal.entries.map(({ tag }) => tag + ".sql");
  if (!isDeepStrictEqual(files, names))
    throw Error("D1 files do not match the Drizzle journal");
  return names.map((name, i) => {
    if (
      !name.startsWith(String(i).padStart(4, "0") + "_") ||
      !/^\d{4}_[a-z0-9_]+\.sql$/.test(name)
    )
      throw Error("Unexpected D1 migration name: " + name);
    return { name, sql: readFileSync(dir + "/" + name, "utf8") };
  });
}

function requireApproval({ name, sql }) {
  const hash = createHash("sha256").update(sql).digest("hex");
  if (automatic[name] !== hash)
    throw Error("Coordinate production migration before deploying: " + name);
  for (const statement of sql.split("--> statement-breakpoint")) {
    if (
      !/^(?:CREATE (?:TABLE|(?:UNIQUE )?INDEX) |ALTER TABLE `\w+` ADD )[^;]+;$/i.test(
        statement.trim(),
      )
    )
      throw Error("Manual migration required: " + name);
  }
}

export async function migrateProduction(
  request,
  id,
  apply,
  files = migrations(),
) {
  const path = "/d1/database/" + id;
  const db = await request({ method: "GET", path });
  if (
    db.uuid !== id ||
    db.name !== "pixea-production" ||
    db.jurisdiction !== "eu"
  )
    throw Error("Unexpected production D1 target");

  async function query(sql) {
    const [result] = await request({
      method: "POST",
      path: path + "/query",
      body: { sql },
    });
    if (!result?.success || !Array.isArray(result.results))
      throw Error("Failed to inspect production D1");
    return result.results;
  }
  async function verify(count) {
    const rows = await query("SELECT name FROM d1_migrations ORDER BY id");
    if (
      !rows.length ||
      rows.some(({ name }, i) => files[i]?.name !== name) ||
      (count !== undefined && rows.length !== count)
    )
      throw Error("Unexpected production D1 migration history");
    const local = new DatabaseSync(":memory:");
    try {
      for (const file of files.slice(0, rows.length)) local.exec(file.sql);
      const expected = local
        .prepare(schema)
        .all()
        .map((row) => ({ ...row }));
      if (!isDeepStrictEqual(expected, await query(schema)))
        throw Error("Production schema differs from its migration history");
      for (const file of files.slice(rows.length)) {
        requireApproval(file);
        local.exec(file.sql);
      }
    } finally {
      local.close();
    }
    return rows.length;
  }
  const applied = await verify();
  if (applied < files.length) {
    const { bookmark } = await request({
      method: "GET",
      path: path + "/time_travel/bookmark",
    });
    if (typeof bookmark !== "string" || !bookmark.trim())
      throw Error("Missing D1 recovery bookmark");
    console.log("Production D1 recovery bookmark", bookmark);
    await apply();
    await verify(files.length);
  }
  const check = await query("PRAGMA quick_check");
  if (
    check.length !== 1 ||
    check[0].quick_check !== "ok" ||
    (await query("PRAGMA foreign_key_check")).length
  )
    throw Error("Production D1 integrity check failed");
  console.log("Verified production D1 through", files.at(-1).name);
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { migrations } from "../scripts/migrations.mjs";
import { adminAccess, studioAccess } from "../src/db/permissions.ts";
import { assignedRoles, can } from "../src/lib/acl.ts";
import { userSchema } from "../src/db/validation.ts";

test("account backfill preserves each old combination, revoked roles and studio data", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const files = migrations();
  for (const f of files.slice(0, 25)) db.exec(f.sql);
  db.exec(`
    INSERT INTO user(id,role,emailVerified) VALUES
      ('buyer','customer',1),('studio','customer',1),('staff','admin',1),
      ('both','admin',1),('inactive','customer',1),('revoked','admin',1),
      ('pending','admin',NULL);
    INSERT INTO photographer(userId,enabled,name) VALUES
      ('studio',1,'Studio'),('both',1,'Two'),('inactive',0,'Inactive'),
      ('revoked',1,'Revoked'),('pending',1,'Pending');
  `);
  db.exec(files[25].sql);
  db.exec("UPDATE user SET roles=json_array('customer') WHERE id='revoked'");
  const sql = readFileSync("scripts/backfill-account-roles.sql", "utf8");
  db.exec(sql);
  const all =
    db.prepare(`SELECT user.id,roles,emailVerified,${adminAccess} staff,${studioAccess} studio
      FROM user LEFT JOIN photographer p ON p.userId=user.id`);
  const expected = {
    buyer: ["customer"],
    studio: ["customer", "photographer"],
    staff: ["customer", "admin"],
    both: ["customer", "photographer", "admin"],
    inactive: ["customer"],
    revoked: ["customer"],
    pending: ["customer", "photographer", "admin"],
  };
  const migrated = all.all();
  assert.equal(migrated.length, Object.keys(expected).length);
  for (const row of migrated) {
    const roles = JSON.parse(row.roles);
    assert.deepEqual(roles, expected[row.id]);
    const user = { roles: assignedRoles(roles), verified: !!row.emailVerified };
    assert.equal(can(user, "manageGalleries"), !!row.studio);
    assert.equal(can(user, "backOffice"), user.verified && !!row.staff);
  }
  assert.equal(
    db.prepare("SELECT name FROM photographer WHERE userId='inactive'").get()
      .name,
    "Inactive",
  );
  db.exec(
    "UPDATE photographer SET enabled=1-enabled; UPDATE user SET role='customer';",
  );
  db.exec(sql);
  assert.deepEqual(all.all(), migrated);
  db.exec("UPDATE user SET role='admin',roles=NULL WHERE id='inactive'");
  const stale = all.all().find((r) => r.id === "inactive");
  assert.deepEqual(assignedRoles(stale.roles), ["customer"]);
  assert.equal(stale.staff, 0);
  assert.equal(stale.studio, 0);
});

test("elevated roles are independent and require a verified account", () => {
  for (const admin of [true, false])
    for (const photographer of [true, false])
      for (const verified of [true, false]) {
        const roles = assignedRoles([
          ...(admin ? ["admin"] : []),
          ...(photographer ? ["photographer"] : []),
        ]);
        const user = { roles, verified };
        assert.equal(can(user, "backOffice"), admin && verified);
        assert.equal(can(user, "manageGalleries"), photographer && verified);
        assert.equal(userSchema.shape.roles.safeParse(roles).success, true);
      }
  for (const roles of [
    [],
    ["admin"],
    ["customer", "admin", "admin"],
    ["customer", "professional"],
  ])
    assert.equal(userSchema.shape.roles.safeParse(roles).success, false);
});

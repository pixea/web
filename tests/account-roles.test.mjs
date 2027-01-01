import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { migrations } from "../scripts/migrations.mjs";
import { adminAccess, studioAccess } from "../src/db/permissions.ts";
import { assignedRoles, can } from "../src/lib/acl.ts";
import { userSchema } from "../src/db/validation.ts";

test("a retained studio profile cannot restore a revoked role", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of migrations()) db.exec(file.sql);
  db.exec(`
    INSERT INTO user(id,emailVerified,roles) VALUES
      ('owner',1,json_array('customer','photographer','admin'));
    INSERT INTO photographer(userId,name) VALUES ('owner','Studio');
  `);
  const access =
    db.prepare(`SELECT ${adminAccess} staff, ${studioAccess} studio, p.name
    FROM user JOIN photographer p ON p.userId=user.id`);
  assert.equal(access.get().studio, 1);
  db.exec("UPDATE user SET roles=json_array('customer','admin')");
  const revoked = access.get();
  assert.equal(revoked.studio, 0);
  assert.equal(revoked.staff, 1);
  assert.equal(revoked.name, "Studio");
  db.exec("UPDATE user SET roles=NULL, role='admin'");
  assert.equal(access.get().studio, 0);
  assert.equal(access.get().staff, 0);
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

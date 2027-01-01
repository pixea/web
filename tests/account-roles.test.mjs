import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { migrations } from "../scripts/migrations.mjs";
import { adminAccess, mcpMember, studioAccess } from "../src/db/permissions.ts";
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

test("staff, studio and beta decisions stay independent across accounts", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of migrations()) db.exec(file.sql);
  const account = db.prepare(
    "INSERT INTO user(id,email,emailVerified,roles) VALUES (?,?,?,?)",
  );
  const profile = db.prepare(
    "INSERT INTO photographer(userId,name) VALUES (?,?)",
  );
  const invite = db.prepare("INSERT INTO mcpBeta(userId,email) VALUES (?,?)");
  const permissions = db.prepare(`
    SELECT ${adminAccess} staff, ${studioAccess} studio, ${mcpMember} beta
    FROM user LEFT JOIN photographer p ON p.userId=user.id WHERE user.id=?
  `);
  // Staff with both roles have their own studio, not a higher staff tier.
  // A beta invitation does not confer either elevated permission.
  for (const [id, roles, verified, invited, expected] of [
    ["buyer-a", [], true, true, [0, 0, 1]],
    ["buyer-b", [], true, false, [0, 0, 0]],
    ["studio-a", ["photographer"], true, true, [0, 1, 1]],
    ["studio-b", ["photographer"], true, false, [0, 1, 0]],
    ["staff", ["admin"], true, true, [1, 0, 1]],
    ["dual", ["admin", "photographer"], true, true, [1, 1, 1]],
    ["pending", ["admin", "photographer"], false, true, [0, 0, 0]],
  ]) {
    const email = id + "@example.invalid";
    const user = { roles: assignedRoles(roles), verified };
    account.run(id, email, verified ? 1 : null, JSON.stringify(user.roles));
    if (roles.includes("photographer")) profile.run(id, id);
    if (invited) invite.run(id, email);
    assert.deepEqual(Object.values(permissions.get(id)), expected, id);
    assert.equal(can(user, "backOffice"), Boolean(expected[0]), id);
    assert.equal(can(user, "manageGalleries"), Boolean(expected[1]), id);
  }

  db.exec("UPDATE user SET email='new@example.invalid' WHERE id='dual'");
  assert.deepEqual(Object.values(permissions.get("dual")), [1, 1, 0]);
  db.exec("DELETE FROM mcpBeta WHERE userId='studio-a'");
  assert.deepEqual(Object.values(permissions.get("studio-a")), [0, 1, 0]);
  assert.deepEqual(Object.values(permissions.get("staff")), [1, 0, 1]);
});

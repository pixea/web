import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { studioSite } from "../src/studios/hosts.ts";
import { assignedRoles, can } from "../src/lib/acl.ts";
import { adminAccess, studioAccess } from "../src/db/permissions.ts";
import {
  homepage,
  logoColours,
  styleHints,
  theme,
} from "../src/studios/identity.ts";
import { contrast } from "../src/components/shop/contrast.ts";

test("session and raw D1 checks agree for legacy and explicit roles, even when old flags disagree", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE user(id, role, roles, emailVerified); CREATE TABLE photographer(userId, enabled); INSERT INTO user VALUES (1,NULL,NULL,NULL); INSERT INTO photographer VALUES (1,0)",
  );
  try {
    for (const roles of [
      null,
      ["customer"],
      ["customer", "admin"],
      ["customer", "photographer"],
      ["customer", "admin", "photographer"],
    ]) {
      for (const role of ["customer", "admin"])
        for (const enabled of [0, 1])
          for (const verified of [false, true]) {
            db.prepare("UPDATE user SET role=?, roles=?, emailVerified=?").run(
              role,
              roles && JSON.stringify(roles),
              verified ? 1 : null,
            );
            db.prepare("UPDATE photographer SET enabled=?").run(enabled);
            const account = {
              roles: assignedRoles(roles, role, !!enabled),
              verified,
            };
            const admin = roles ? roles.includes("admin") : role === "admin";
            const photographer =
              verified && (roles ? roles.includes("photographer") : !!enabled);
            assert.equal(can(account, "backOffice"), admin);
            assert.equal(can(account, "manageGalleries"), photographer);
            const row = db
              .prepare(
                `SELECT ${adminAccess} AS staff, ${studioAccess} AS studio FROM user JOIN photographer p ON user.id=p.userId`,
              )
              .get();
            assert.equal(!!row.staff, admin);
            assert.equal(!!row.studio, photographer);
          }
    }
    assert.equal(can({ verified: true }, "manageGalleries"), false);
    assert.equal(can(null, "backOffice"), false);
  } finally {
    db.close();
  }
});

test("studio website is a public HTTPS homepage without credentials or tracking parameters", () => {
  assert.equal(homepage("  Lipa.STUDIO/  "), "https://lipa.studio");
  assert.equal(homepage("https://www.lipa.studio"), "https://www.lipa.studio");
  for (const invalid of [
    "",
    "http://lipa.studio",
    "127.0.0.1",
    "https://[::1]",
    "localhost",
    "sub.localhost",
    "example.local",
    "metadata.internal",
    "pixea.sk",
    "studio.pixea.sk",
    "https://me:password@lipa.studio",
    "lipa.studio:8443",
    "lipa.studio/contact",
    "lipa.studio?data",
    "lipa.studio#hash",
    "file:///tmp/test",
  ]) {
    assert.equal(homepage(invalid), undefined, invalid);
  }
});

test("website hints prioritise theme colour, deduplicate equivalent hex colours and classify type", () => {
  assert.deepEqual(
    styleHints(
      "body{background:#fff;color:#ACE;font-family:Georgia,serif} h1{color:#ffffff}",
      "#aAcCeE",
    ),
    { colours: ["#aaccee", "#ffffff"], typography: "classic" },
  );
  assert.equal(
    styleHints("body{font-family:system-ui,sans-serif}").typography,
    "minimal",
  );
  assert.equal(
    styleHints("body{font-family:Montserrat,sans-serif}").typography,
    "montserrat",
  );
  assert.deepEqual(styleHints("body{color:inherit}"), {
    colours: [],
    typography: undefined,
  });
});

test("logo sampling ignores transparent padding and groups antialiased colours ahead of white", () => {
  const pixels = new Uint8ClampedArray([
    255, 0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
    50, 96, 77, 255, 52, 98, 79, 255, 192, 109, 72, 255,
  ]);
  assert.deepEqual(logoColours(pixels), ["#33614e", "#c06d48", "#ffffff"]);
  assert.deepEqual(logoColours(new Uint8ClampedArray(16)), []);
});

test("brand controls and links keep contrast with pale, saturated and dark artwork", () => {
  for (const accent of [
    "#ffffff",
    "#000000",
    "#eeeeee",
    "#f5a500",
    "#0900ee",
    "#ffff00",
    "red;",
  ]) {
    const s = theme({ accent, background: accent, typography: "classic" });
    assert.ok(contrast(s["--studio-action"], "#ffffff") >= 7);
    assert.ok(contrast(s["--studio-link"], s["--studio-paper"]) >= 7);
    assert.ok(contrast(s["--studio-bright"], s["--studio-dark"]) >= 7);
    assert.ok(!s["--studio-accent"].includes(";"));
  }
});

test("only known preview hosts can manage studios on a protected preview deployment", () => {
  for (const host of [
    "dev.pixea.sk",
    "e127abc7.pixea.sk",
    "e127abc7-pixea-production.duras.workers.dev",
    "codex-photographer-roles-8c24db101f.pixea.sk",
  ]) {
    const site = studioSite(host, "preview");
    assert.equal(site.preview, true);
    assert.equal(site.root, host);
    assert.equal(site.domain, "pixea.sk");
    assert.equal(studioSite(host, "production").root, "pixea.sk");
  }
  for (const host of [
    "lipa.pixea.sk",
    "e127abc7.pixea.sk.other.com",
    "dev.other.com",
    "e127abc7-pixea-production.other.workers.dev",
  ]) {
    assert.equal(studioSite(host, "preview").preview, false);
    assert.notEqual(studioSite(host, "preview").root, host);
  }
  assert.equal(studioSite("lipa.localhost:8787").root, "localhost:8787");
});
